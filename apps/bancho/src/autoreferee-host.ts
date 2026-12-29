/**
 * Host adapter for `@osutourney/autoreferee`.
 * DB persistence + Redis affinity stay in osutourney; match FSM lives in the library.
 */
import {
  createLobbyCapacityGate,
  createMatchReferee,
  classicDraftPreset,
  type BanchoIrcClient,
  type CreateMatchRefereeOptions,
  type LobbyCapacityGate,
  type MatchReferee,
  type RefereeDispatch,
  type RefereeEventMap,
} from '@osutourney/autoreferee';
import type { AuditWriter } from '@osutourney/audit';
import {
  appendLobbyMpId,
  fetchLatestMapScores,
  forfeitLobby,
  finalizeQualifierStandings,
  patchLobbyDraftScore,
  persistAutorefMapScores,
  setLobbyDraftMode,
  startLobbyDraft,
  readDraftFromResult,
  settleLobbyResult,
  type BracketRepository,
  type CompetitionRepository,
  type OsuMatchFetcher,
} from '@osutourney/competition';
import { type BanchoIrcCommand, type BanchoLobbyCommand } from '@osutourney/contracts/competition';
import type { Database } from '@osutourney/database';
import type { BanchoAffinityStore } from '@osutourney/bancho-bot';
import { createLogger } from '@osutourney/observability';
import { buildMatchRefereeOptions } from './build-match-options.js';
import { isRoomClosed, resumeFromLobby } from './resume-room.js';

const log = createLogger('bancho:autoref');

/** osu! may take some seconds to publish a finished game; the engine waits longer than all of these. */
const SCORE_RETRY_MS = [0, 2_000, 3_000, 5_000, 8_000, 12_000];

/** Runs a non-critical persistence step; a failure is logged, never silent, and never aborts the FSM. */
async function bestEffort(step: string, lobbyId: number, run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (error) {
    log.warn(`best_effort.${step}.failed`, { lobbyId, error: String(error) });
  }
}

/** Scores of the game that just ended, asking again until osu! publishes them. */
async function fetchPublishedScores(...args: Parameters<typeof fetchLatestMapScores>) {
  let failure: unknown;
  for (const delay of SCORE_RETRY_MS) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      failure = undefined;
      const rows = await fetchLatestMapScores(...args);
      if (rows.length) return rows;
    } catch (error) {
      failure = error;
    }
  }
  if (failure) throw failure;
  return [];
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function channelFromExternalId(externalId: string): string {
  return externalId.startsWith('#') ? externalId : `#mp_${externalId}`;
}

function channelFromLobby(lobby: Record<string, unknown> | undefined): string | undefined {
  if (!lobby) return undefined;
  if (typeof lobby.externalId === 'string' && lobby.externalId) {
    return channelFromExternalId(lobby.externalId);
  }
  const settings = lobby.settings && typeof lobby.settings === 'object'
    ? lobby.settings as Record<string, unknown>
    : {};
  if (typeof settings.osuLobbyId === 'string') return `#mp_${settings.osuLobbyId}`;
  return undefined;
}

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

  async function persistAutorefSnapshot(lobbyId: number, match: MatchReferee) {
    await bestEffort('snapshot', lobbyId, async () => {
      const snap = match.getSnapshot();
      await input.repo.patchLobbySettings(lobbyId, { autoref_snapshot: snap });
      const matchRow = await input.repo.getMatchByLobby(lobbyId);
      if (!matchRow?.id) return;
      // Only its own key: the draft score of the same match is saved at the same time.
      await input.repo.mergeMatchResult(matchRow.id, { autoref: snap });
    });
  }

  /** Who stopped or restarted the bot, for disputes and for the dashboard to refresh. */
  async function recordPanic(lobbyId: number, action: string, by: string) {
    const editionId = (await input.repo.getLobby(lobbyId))?.edition_id;
    await input.audit({
      action,
      entityType: 'lobby',
      entityId: String(lobbyId),
      after: { by },
      metadata: { room: `lobby:${lobbyId}`, lobby_id: lobbyId, edition_id: editionId },
    });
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
    // Saved with the lobby: after a restart, a map already counted must not count again.
    const saved = recordOf((await input.repo.getLobby(args.lobbyId))?.settings).autoref_counted_games;
    const countedGameIds = new Set<string>(args.resume && Array.isArray(saved) ? saved.map(String) : []);

    /** Reads the end of a map Bancho announced while nobody was listening. */
    const catchUp = () => bestEffort('catch_up', args.lobbyId, async () => {
      const snap = match.getSnapshot();
      const mpId = match.getState().mpId;
      if (!input.osuFetcher || !mpId || snap.mapInProgress !== true) return;
      const beatmapId = options.mappool.slots.find((row) => row.slot === snap.currentSlot)?.beatmapId;
      if (!beatmapId) return;
      const finished = await fetchLatestMapScores(input.osuFetcher, mpId, { beatmapId, countedGameIds });
      if (finished.length) await match.dispatch({ type: 'map.finished' });
    });

    match.on('hold', async ({ by }) => {
      await bestEffort('panic', args.lobbyId, async () => {
        await input.repo.patchLobbySettings(args.lobbyId, { autoref_panic: { by, at: new Date().toISOString() } });
        await recordPanic(args.lobbyId, 'lobby.autoreferee-panic', by);
      });
      await bestEffort('alert_staff', args.lobbyId, async () => input.alertStaff?.(args.lobbyId, by));
    });

    match.on('release', async ({ by }) => {
      await bestEffort('release_panic', args.lobbyId, async () => {
        await input.repo.patchLobbySettings(args.lobbyId, { autoref_panic: null });
        await recordPanic(args.lobbyId, 'lobby.autoreferee-resume', by);
      });
      await catchUp();
    });

    match.on('error', ({ message, cause }) => {
      log.warn('referee.error', { lobbyId: args.lobbyId, message, error: String(cause) });
    });

    match.on('lobby_created', async (event) => {
      mpToLobby.set(event.mpId, args.lobbyId);
      await appendLobbyMpId(input.repo, input.audit, args.lobbyId, event.mpId);
      await input.affinity.bindMp(event.mpId, args.lobbyId);
      await persistAutorefSnapshot(args.lobbyId, match);
    });

    match.on('announce', ({ message }) => log.info('referee.announce', { lobbyId: args.lobbyId, message }));

    match.on('phase', async () => {
      await persistAutorefSnapshot(args.lobbyId, match);
    });

    match.on('map_finished', async (event) => {
      const base = {
        lobbyId: args.lobbyId,
        mpId: event.mpId,
        beatmapId: event.beatmapId,
        slot: event.slot,
      };
      log.info('map_finished', base);
      await persistAutorefSnapshot(args.lobbyId, match);

      if (!input.osuFetcher) {
        log.warn('map_finished.no_fetcher', base);
        return;
      }
      if (!event.mpId) {
        log.warn('map_finished.no_mpId', base);
        return;
      }

      try {
        // Ranking metric (edition / slot) is independent of Bancho MP scoremode.
        const slot = options.mappool.slots.find((row) =>
          (event.slot && row.slot === event.slot)
          || (event.beatmapId && row.beatmapId === String(event.beatmapId)));
        const rankingMetric = slot?.rankingMetric
          ?? options.rankingMetric
          ?? 'score';
        const fetched = await fetchPublishedScores(input.osuFetcher, event.mpId, {
          beatmapId: event.beatmapId,
          winCondition: rankingMetric,
          countedGameIds,
        });
        if (!fetched.length) log.warn('score.apply.not_published', base);
        for (const row of fetched) countedGameIds.add(row.gameId);
        await bestEffort('counted_games', args.lobbyId, async () =>
          input.repo.patchLobbySettings(args.lobbyId, { autoref_counted_games: [...countedGameIds] }));
        // Any WC: missing metric already 0 from fetch; DC / absent player → 0.
        const byId = new Map(fetched.map(({ gameId: _gameId, ...row }) => [row.osuId, row]));
        for (const osuId of event.disconnectedOsuIds) {
          if (!byId.has(osuId)) {
            byId.set(osuId, { osuId, score: 0, mods: [] });
          } else if (options.rules.format === 'team_match') {
            byId.set(osuId, { ...byId.get(osuId)!, score: 0 });
          }
        }
        await match.dispatch({
          type: 'score.apply',
          scores: [...byId.values()].map((row) => ({
            osuId: row.osuId,
            score: row.score,
            mods: row.mods,
            username: row.username,
            team: row.team,
          })),
        });
        log.info('score.apply.applied', { ...base, scores: byId.size });
        await persistAutorefSnapshot(args.lobbyId, match);
      } catch (error) {
        // The engine goes on by itself when no score arrives.
        log.error('score.apply.fetch_failed', { ...base, error: String(error) });
      }
    });

    // Scores are saved in order, and `finished` waits for them: the standings need the last map.
    let savingScores: Promise<void> = Promise.resolve();
    match.on('score', (score) => {
      savingScores = savingScores.then(() => saveScore(score));
      return savingScores;
    });

    const saveScore = async (score: RefereeEventMap['score']): Promise<void> => {
      // The draft may not exist yet on pure qualifier paths.
      await bestEffort('draft_score', args.lobbyId, () =>
        patchLobbyDraftScore(input.repo, input.audit, args.lobbyId, {
          red: score.red,
          blue: score.blue,
        }),
      );
      await bestEffort('map_scores', args.lobbyId, () =>
        persistAutorefMapScores(input.repo, input.audit, args.lobbyId, {
          mapScores: score.mapScores,
          slot: score.slot,
          beatmapId: score.beatmapId,
          red: score.red,
          blue: score.blue,
        }),
      );
      await persistAutorefSnapshot(args.lobbyId, match);
    };

    let forfeited = false;
    match.on('forfeit', (event) => {
      forfeited = true;
      // In the same queue as the scores: `finished` comes right after and must see the outcome.
      savingScores = savingScores.then(() => bestEffort('forfeit', args.lobbyId, async () => {
        const settings = recordOf((await input.repo.getLobby(args.lobbyId))?.settings);
        const forfeit = (outcome: Parameters<typeof forfeitLobby>[3]) =>
          forfeitLobby(input.repo, input.audit, args.lobbyId, outcome, undefined, input.brackets);
        // Nobody came: the better seed goes through, as the referee announces in the room.
        const seeds = options.teams;
        const loser = event.both
          ? (seeds.red?.seed ?? 999) <= (seeds.blue?.seed ?? 999) ? 'blue' : 'red'
          : event.side;
        if (loser === 'red') {
          const blue = settings.blue_team_id;
          return typeof blue === 'number' ? forfeit({ winner_team_id: blue }) : forfeit({ side: 'home' });
        }
        if (loser === 'blue') {
          const red = settings.red_team_id;
          return typeof red === 'number' ? forfeit({ winner_team_id: red }) : forfeit({ side: 'away' });
        }
      }));
      return savingScores;
    });

    match.on('finished', async () => {
      await savingScores;
      await bestEffort('finish_status', args.lobbyId, async () => {
        if (!forfeited) await input.repo.patchLobby(args.lobbyId, { status: 'finished', endedAt: new Date() });
        await input.repo.patchLobbySettings(args.lobbyId, { finished_at: new Date().toISOString() });
      });
      if (options.rules.format === 'qualifier' || options.rules.format === 'play_all') {
        await bestEffort('standings', args.lobbyId, async () => {
          await finalizeQualifierStandings(input.repo, input.audit, args.lobbyId);
        });
      } else if (!forfeited) {
        await bestEffort('result', args.lobbyId, async () => {
          const outcome = await settleLobbyResult(input.repo, input.brackets, input.audit, args.lobbyId);
          log.info('result', { lobbyId: args.lobbyId, advanced: outcome.advanced });
        });
      }
      await persistAutorefSnapshot(args.lobbyId, match);
      const state = match.getState();
      await releaseLobby(args.lobbyId, state.mpId);
    });

    await match.start();
    await catchUp();
    return match;
  }

  /** A single order for a room nobody referees must not keep the connection open. */
  async function handleIrcCommand(command: BanchoIrcCommand): Promise<Record<string, unknown>> {
    try {
      return await runIrcCommand(command);
    } finally {
      if (!live.has(command.lobby_id) && !starting.has(command.lobby_id)) {
        await bestEffort('release', command.lobby_id, async () =>
          input.onRelease?.(command.accountKey ?? input.accountKey, command.lobby_id));
      }
    }
  }

  async function runIrcCommand(command: BanchoIrcCommand): Promise<Record<string, unknown>> {
    const irc = await clientFor(command.accountKey, command.lobby_id);
    const lobby = await input.repo.getLobby(command.lobby_id);
    const channel = typeof command.payload.channel === 'string'
      ? command.payload.channel
      : typeof command.payload.externalId === 'string'
        ? channelFromExternalId(String(command.payload.externalId))
        : channelFromLobby(lobby as Record<string, unknown> | undefined);

    switch (command.type) {
      case 'invite_player': {
        if (!channel) throw new Error('Lobby has no Bancho channel');
        const target = String(command.payload.osuId ?? command.payload.username ?? '');
        if (!target) throw new Error('invite target required');
        await irc.invitePlayer(channel, target);
        return { ok: true, channel, target };
      }
      case 'addref': {
        if (!channel) throw new Error('Lobby has no Bancho channel');
        const target = String(command.payload.osuId ?? command.payload.username ?? '');
        if (!target) throw new Error('addref target required');
        await irc.addref(channel, target);
        return { ok: true, channel, target };
      }
      case 'announce': {
        if (!channel) return { skipped: true, reason: 'no_channel' };
        await irc.sendMessage(channel, String(command.payload.message ?? ''));
        return { ok: true, channel };
      }
      case 'close_lobby': {
        if (!channel) return { skipped: true, reason: 'no_channel' };
        const liveMatch = live.get(command.lobby_id);
        if (liveMatch) await liveMatch.close();
        else await irc.closeLobby(channel);
        await releaseLobby(command.lobby_id, undefined, command.accountKey);
        return { ok: true, channel };
      }
      case 'inspect_ready': {
        if (!channel) throw new Error('Lobby has no Bancho channel');
        const inspected = await irc.inspectLobbyReady(channel);
        return { ok: true, channel, ...inspected };
      }
      case 'set_map': {
        if (!channel) throw new Error('Lobby has no Bancho channel');
        await irc.setMap(
          channel,
          String(command.payload.beatmap_id ?? ''),
          Array.isArray(command.payload.mods) ? command.payload.mods.map(String) : undefined,
          typeof command.payload.mode === 'number' ? command.payload.mode : undefined,
        );
        return { ok: true, channel };
      }
      case 'start_match': {
        if (!channel) throw new Error('Lobby has no Bancho channel');
        await irc.startMatch(channel);
        return { ok: true, channel };
      }
      case 'create_lobby': {
        // Auto-ref path uses MatchReferee.start(); keep for ops smoke only.
        const created = await irc.createMultiLobby(String(command.payload.name ?? `OT ${String(command.lobby_id).slice(0, 8)}`));
        await appendLobbyMpId(input.repo, input.audit, command.lobby_id, created.mpId);
        await input.affinity.bindMp(created.mpId, command.lobby_id);
        return { ok: true, ...created };
      }
      default:
        return { skipped: true, reason: `unsupported_irc_command:${command.type}` };
    }
  }

  async function handleLobbyCommand(command: BanchoLobbyCommand): Promise<Record<string, unknown>> {
    switch (command.type) {
      case 'start_auto_ref': {
        const payload = command.payload ?? {};
        const lobbyRow = await input.repo.getLobby(command.lobby_id);
        const lobbySettings = lobbyRow?.settings && typeof lobbyRow.settings === 'object'
          ? lobbyRow.settings as Record<string, unknown>
          : {};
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
          await persistAutorefSnapshot(command.lobby_id, match);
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
        const settings = lobby.settings && typeof lobby.settings === 'object'
          ? lobby.settings as Record<string, unknown>
          : {};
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
        await persistAutorefSnapshot(lobbyId, match);
        await bestEffort('detach', lobbyId, () => match.detach());
      }
      live.clear();
      // Shared broker sockets are closed by the broker, not by a single match host.
      if (input.irc) await input.irc.disconnect();
      return handedOver;
    },
  };
}

;
