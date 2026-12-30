/**
 * Host adapter for `@osutourney/autoreferee`.
 * DB persistence + Redis affinity stay in osutourney; match FSM lives in the library.
 */
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';
import {
  createLobbyCapacityGate,
  createMatchReferee,
  classicDraftPreset,
  type BanchoIrcClient,
  type CreateMatchRefereeOptions,
  type LobbyCapacityGate,
  type MatchReferee,
  type RefereeDispatch,
} from '@osutourney/autoreferee';
import type { AuditWriter } from '@osutourney/audit';
import {
  setLobbyDraftMode,
  startLobbyDraft,
  readDraftFromResult,
  type BracketRepository,
  type CompetitionRepository,
  type OsuMatchFetcher,
} from '@osutourney/competition';
import { type BanchoIrcCommand, type BanchoLobbyCommand } from '@osutourney/contracts/competition';
import type { Database } from '@osutourney/database';
import type { BanchoAffinityStore } from '@osutourney/bancho-bot';
import { buildMatchRefereeOptions } from './build-match-options.js';
import { isRoomClosed, resumeFromLobby } from './resume-room.js';
import { bestEffort, log, recordOf } from './host-support.js';
import { persistAutorefSnapshot, recordMatch } from './match-recording.js';
import { runRoomCommand } from './room-commands.js';

export type AutorefereeHost = {
  /** Only set on processes that own IRC sessions. */
  irc?: BanchoIrcClient;
  capacity: LobbyCapacityGate;
  getMatch(lobbyId: number): MatchReferee | undefined;
  liveLobbyCount(): number;
  startMatch(input: {
    lobbyId: number;
    options?: CreateMatchRefereeOptions;
    payload?: Record<string, unknown>;
    accountKey?: string;
  }): Promise<MatchReferee>;
  dispatch(lobbyId: number, action: RefereeDispatch): Promise<void>;
  handleIrcCommand(command: BanchoIrcCommand): Promise<Record<string, unknown>>;
  handleLobbyCommand(command: BanchoLobbyCommand): Promise<Record<string, unknown>>;
  /** Stops refereeing the matches of an account another worker took over. */
  abandonAccount(accountKey: string): Promise<void>;
  /** Lets go of every match without closing its room, and returns them for another worker. */
  close(): Promise<number[]>;
};

export async function createAutorefereeHost(input: {
  /** Direct client (legacy/single-account/dev). Prefer `resolveIrc` with the broker. */
  irc?: BanchoIrcClient;
  /** Session-broker lookup per edition account. */
  resolveIrc?: (accountKey: string | undefined, lobbyId: number) => Promise<BanchoIrcClient>;
  onRelease?: (accountKey: string | undefined, lobbyId: number) => Promise<void>;
  accountKey?: string;
  maxConcurrent?: number;
  accountId: string;
  db: Database;
  repo: CompetitionRepository;
  brackets: BracketRepository;
  audit: AuditWriter;
  affinity: BanchoAffinityStore;
  /** osu! API fetcher — required for live score enrichment after each map. */
  osuFetcher?: OsuMatchFetcher;
  /** Calls people to a room the bot stopped refereeing. */
  alertStaff?: (lobbyId: number, by: string) => Promise<void>;
}): Promise<AutorefereeHost> {
  if (!input.irc && !input.resolveIrc) throw new Error('irc client or resolveIrc required');

  async function clientFor(accountKey: string | undefined, lobbyId: number) {
    return input.resolveIrc
      ? input.resolveIrc(accountKey ?? input.accountKey, lobbyId)
      : input.irc!;
  }

  const capacity = createLobbyCapacityGate(input.maxConcurrent ?? 4);
  /** Bancho limits the rooms of each account, so every edition account has its own places. */
  const accountGates = new Map<string, LobbyCapacityGate>();
  const live = new Map<number, MatchReferee>();
  const starting = new Map<number, Promise<MatchReferee>>();
  const mpToLobby = new Map<string, number>();
  const lobbyAccounts = new Map<number, string | undefined>();

  function gateFor(accountKey: string | undefined) {
    if (!accountKey) return capacity;
    const gate = accountGates.get(accountKey) ?? createLobbyCapacityGate(input.maxConcurrent ?? 4);
    accountGates.set(accountKey, gate);
    return gate;
  }

  async function releaseLobby(lobbyId: number, mpId?: string, commandAccountKey?: string) {
    live.delete(lobbyId);
    if (mpId) mpToLobby.delete(mpId);
    // Dispatch assigns affinity under `accountKey` when an edition session owns
    // the lobby; release with the same key or capacity never comes down.
    const accountKey = lobbyAccounts.get(lobbyId) ?? commandAccountKey;
    await input.affinity.releaseLobby(lobbyId, accountKey ?? input.accountId, mpId);
    await input.onRelease?.(accountKey ?? input.accountKey, lobbyId);
    lobbyAccounts.delete(lobbyId);
  }

  type StartArgs = {
    lobbyId: number;
    options?: CreateMatchRefereeOptions;
    payload?: Record<string, unknown>;
    accountKey?: string;
    resume?: CreateMatchRefereeOptions['resume'];
  };

  /** One referee per lobby, even when it is asked for twice at the same time. */
  async function startMatch(args: StartArgs): Promise<MatchReferee> {
    const pending = starting.get(args.lobbyId);
    if (pending) return pending;
    const existing = live.get(args.lobbyId);
    if (existing) return existing;
    const start = openMatch(args).catch(async (error: unknown) => {
      // A room that never opened must not keep its place nor look alive to the next attempt.
      await live.get(args.lobbyId)?.detach();
      await bestEffort('release_failed_start', args.lobbyId, () => releaseLobby(args.lobbyId, undefined, args.accountKey));
      throw error;
    }).finally(() => starting.delete(args.lobbyId));
    starting.set(args.lobbyId, start);
    return start;
  }

  async function openMatch(args: StartArgs): Promise<MatchReferee> {
    const accountKey = args.accountKey ?? input.accountKey;
    lobbyAccounts.set(args.lobbyId, accountKey);
    const built = args.options ?? await buildMatchRefereeOptions({
      db: input.db,
      repo: input.repo,
      lobbyId: args.lobbyId,
      payload: args.payload,
    });
    const options: CreateMatchRefereeOptions = args.resume
      ? { ...built, resume: args.resume }
      : built;

    const gate = gateFor(accountKey);
    // Waiting for a place would block every other command of this worker.
    if (gate.activeCount() >= (input.maxConcurrent ?? 4)) throw new Error('bancho_capacity_exceeded');
    const irc = await clientFor(accountKey, args.lobbyId);
    const match = createMatchReferee(irc, options, { capacity: gate });
    live.set(args.lobbyId, match);
    const catchUp = await recordMatch(input, {
      lobbyId: args.lobbyId,
      match,
      options,
      resume: args.resume,
      roomCreated: (mpId) => mpToLobby.set(mpId, args.lobbyId),
      release: (mpId) => releaseLobby(args.lobbyId, mpId),
    });

    await match.start();
    await catchUp();
    return match;
  }

  /** A single order for a room nobody referees must not keep the connection open. */
  async function handleIrcCommand(command: BanchoIrcCommand): Promise<Record<string, unknown>> {
    try {
      return await runRoomCommand({
        repo: input.repo,
        audit: input.audit,
        affinity: input.affinity,
        clientFor,
        liveMatch: (lobbyId) => live.get(lobbyId),
        release: (lobbyId, accountKey) => releaseLobby(lobbyId, undefined, accountKey),
      }, command);
    } finally {
      if (!live.has(command.lobby_id) && !starting.has(command.lobby_id)) {
        await bestEffort('release', command.lobby_id, async () =>
          input.onRelease?.(command.accountKey ?? input.accountKey, command.lobby_id));
      }
    }
  }

  async function handleLobbyCommand(command: BanchoLobbyCommand): Promise<Record<string, unknown>> {
    switch (command.type) {
      case 'start_auto_ref': {
        const payload = command.payload ?? {};
        const lobbyRow = await input.repo.getLobby(command.lobby_id);
        const lobbySettings = readLobbySettings(lobbyRow?.settings);
        if (lobbySettings.autorefereeEnabled !== true) {
          await releaseLobby(command.lobby_id, undefined, command.accountKey);
          return { skipped: true, reason: 'autoreferee_disabled' };
        }
        const existing = await input.repo.getMatchByLobby(command.lobby_id);
        const draft = readDraftFromResult(existing?.result);
        if (!draft) {
          await startLobbyDraft(input.repo, input.audit, command.lobby_id, {
            mode: 'auto',
            mappool_id: typeof payload.mappool_id === 'number' ? payload.mappool_id : undefined,
            rules: typeof payload.rules === 'object' && payload.rules
              ? payload.rules as Parameters<typeof startLobbyDraft>[3]['rules']
              : undefined,
            allowAuto: true,
          });
        } else if (draft.mode !== 'auto') {
          // Turned off and on again: left as manual, a deploy would drop the match.
          await setLobbyDraftMode(input.repo, input.audit, command.lobby_id, 'auto');
        }
        const running = live.get(command.lobby_id);
        if (running) {
          await running.dispatch({ type: 'resume', by: 'staff' });
          return { ok: true, referee_id: running.id, state: running.getState() };
        }
        // Turned on again: it goes back to the room it left, if that is still open.
        const lobbyNow = await input.repo.getLobby(command.lobby_id);
        const matchNow = await input.repo.getMatchByLobby(command.lobby_id);
        let resume = lobbyNow ? resumeFromLobby(lobbyNow, matchNow) : undefined;
        if (resume?.snapshot && await isRoomClosed(input.osuFetcher, resume.mpId)) resume = undefined;
        if (resume) {
          resume = { ...resume, takeBack: { score: readDraftFromResult(matchNow?.result)?.score } };
        }
        const match = await startMatch({ lobbyId: command.lobby_id, payload, accountKey: command.accountKey, resume });
        return { ok: true, referee_id: match.id, state: match.getState() };
      }
      case 'stop_auto_ref': {
        const match = live.get(command.lobby_id);
        if (match) {
          await match.detach();
          const state = match.getState();
          await releaseLobby(command.lobby_id, state.mpId);
          await persistAutorefSnapshot(input, command.lobby_id, match);
        } else {
          await releaseLobby(command.lobby_id, undefined, command.accountKey);
        }
        return { ok: true, stopped: Boolean(match) };
      }
      case 'invite_player':
      case 'create_lobby':
      case 'set_map':
      case 'start_match':
      case 'close_lobby':
      case 'announce':
      case 'addref':
      case 'inspect_ready':
        return handleIrcCommand({
          event_id: command.event_id,
          type: command.type,
          lobby_id: command.lobby_id,
          accountKey: command.accountKey,
          payload: command.payload,
        });
      case 'referee_dispatch': {
        const action = command.payload.action as RefereeDispatch | undefined;
        if (!action || typeof action !== 'object' || !('type' in action)) {
          throw new Error('referee_dispatch requires payload.action');
        }
        const match = live.get(command.lobby_id);
        if (!match) return { skipped: true, reason: 'no_live_referee' };
        // The record of who did what, for disputes.
        log.info('referee.action', {
          lobbyId: command.lobby_id,
          action: action.type,
          ...('user' in action ? { user: action.user } : {}),
          ...('message' in action ? { text: action.message } : {}),
          ...('side' in action ? { side: action.side } : {}),
        });
        await match.dispatch(action);
        return { ok: true, state: match.getState() };
      }
      case 'failover_resume': {
        const lobby = await input.repo.getLobby(command.lobby_id);
        if (!lobby) throw new Error('Lobby not found');
        if (live.has(command.lobby_id)) {
          return { ok: true, resumed: false, reason: 'already_live' };
        }
        const matchRow = await input.repo.getMatchByLobby(command.lobby_id);
        const draft = readDraftFromResult(matchRow?.result);
        const settings = readLobbySettings(lobby.settings);
        if (
          settings.autorefereeEnabled !== true ||
          draft?.mode !== 'auto' ||
          lobby.status === 'closed' ||
          lobby.status === 'finished' ||
          lobby.status === 'forfeit'
        ) {
          await releaseLobby(command.lobby_id, undefined, command.accountKey);
          return { ok: true, resumed: false, reason: 'not_auto_or_closed' };
        }
        // Reattach existing MP when we have an id — never createMultiLobby on reclaim.
        const resume = resumeFromLobby(lobby, matchRow);

        const match = await startMatch({
          lobbyId: command.lobby_id,
          accountKey: command.accountKey,
          resume,
        });
        return {
          ok: true,
          resumed: true,
          reattached: Boolean(resume),
          referee_id: match.id,
          state: match.getState(),
        };
      }
      case 'tick':
      case 'handle_irc_event':
        return { skipped: true, reason: `obsolete_legacy_command:${command.type}` };
      default:
        throw new Error(`unknown lobby command: ${(command as BanchoLobbyCommand).type}`);
    }
  }

  return {
    irc: input.irc,
    capacity,
    getMatch: (lobbyId) => live.get(lobbyId),
    liveLobbyCount: () => live.size,
    startMatch,
    async dispatch(lobbyId, action) {
      const match = live.get(lobbyId);
      if (!match) throw new Error('no_live_referee');
      await match.dispatch(action);
    },
    handleIrcCommand,
    handleLobbyCommand,
    /** Stops refereeing the matches of an account without closing their rooms. */
    async abandonAccount(accountKey) {
      for (const [lobbyId, match] of live) {
        if (lobbyAccounts.get(lobbyId) !== accountKey) continue;
        live.delete(lobbyId);
        lobbyAccounts.delete(lobbyId);
        await bestEffort('abandon', lobbyId, () => match.detach());
      }
    },
    async close() {
      await Promise.allSettled(starting.values());
      const handedOver = [...live.keys()];
      for (const [lobbyId, match] of live) {
        await persistAutorefSnapshot(input, lobbyId, match);
        await bestEffort('detach', lobbyId, () => match.detach());
      }
      live.clear();
      // Shared broker sockets are closed by the broker, not by a single match host.
      if (input.irc) await input.irc.disconnect();
      return handedOver;
    },
  };
}

