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
} from '@osutourney/autoreferee';
import type { AuditWriter } from '@osutourney/audit';
import {
  appendLobbyMpId,
  fetchLatestMapScores,
  forfeitLobby,
  finalizeQualifierStandings,
  patchLobbyDraftScore,
  persistAutorefMapScores,
  startLobbyDraft,
  readDraftFromResult,
  type CompetitionRepository,
  type OsuMatchFetcher,
} from '@osutourney/competition';
import {
  advancementSettingsSchema,
  type BanchoIrcCommand,
  type BanchoLobbyCommand,
} from '@osutourney/contracts';
import type { Database } from '@osutourney/database';
import type { BanchoAffinityStore } from '@osutourney/bancho-bot';
import { createLogger } from '@osutourney/observability';
import { buildMatchRefereeOptions } from './build-match-options.js';

const log = createLogger('bancho:autoref');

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
  }): Promise<MatchReferee>;
  dispatch(lobbyId: number, action: RefereeDispatch): Promise<void>;
  handleIrcCommand(command: BanchoIrcCommand): Promise<Record<string, unknown>>;
  handleLobbyCommand(command: BanchoLobbyCommand): Promise<Record<string, unknown>>;
  close(): Promise<void>;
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
  audit: AuditWriter;
  affinity: BanchoAffinityStore;
  /** osu! API fetcher — required for live score enrichment after each map. */
  osuFetcher?: OsuMatchFetcher;
}): Promise<AutorefereeHost> {
  if (!input.irc && !input.resolveIrc) throw new Error('irc client or resolveIrc required');

  async function clientFor(accountKey: string | undefined, lobbyId: number) {
    return input.resolveIrc
      ? input.resolveIrc(accountKey ?? input.accountKey, lobbyId)
      : input.irc!;
  }

  const capacity = createLobbyCapacityGate(input.maxConcurrent ?? 4);
  const live = new Map<number, MatchReferee>();
  const mpToLobby = new Map<string, number>();
  const lobbyAccounts = new Map<number, string | undefined>();

  async function releaseLobby(lobbyId: number, mpId?: string) {
    live.delete(lobbyId);
    if (mpId) mpToLobby.delete(mpId);
    // Dispatch assigns affinity under `accountKey` when an edition session owns
    // the lobby; release with the same key or capacity never comes down.
    const accountKey = lobbyAccounts.get(lobbyId);
    await input.affinity.releaseLobby(lobbyId, accountKey ?? input.accountId, mpId);
    await input.onRelease?.(accountKey ?? input.accountKey, lobbyId);
    lobbyAccounts.delete(lobbyId);
  }

  async function persistAutorefSnapshot(lobbyId: number, match: MatchReferee) {
    try {
      const snap = match.getSnapshot();
      await input.repo.patchLobbySettings(lobbyId, { autoref_snapshot: snap });
      const matchRow = await input.repo.getMatchByLobby(lobbyId);
      if (matchRow?.id) {
        const result = {
          ...(matchRow.result && typeof matchRow.result === 'object'
            ? matchRow.result as Record<string, unknown>
            : {}),
          autoref: snap,
        };
        await input.repo.patchMatch(matchRow.id, { result });
      }
    } catch {
      // Best-effort FSM snapshot for failover
    }
  }

  async function startMatch(args: {
    lobbyId: number;
    options?: CreateMatchRefereeOptions;
    payload?: Record<string, unknown>;
    resume?: CreateMatchRefereeOptions['resume'];
  }): Promise<MatchReferee> {
    const existing = live.get(args.lobbyId);
    if (existing) return existing;

    const accountKey = typeof args.payload?.accountKey === 'string'
      ? args.payload.accountKey
      : input.accountKey;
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

    const irc = await clientFor(accountKey, args.lobbyId);
    const match = createMatchReferee(irc, options, { capacity });
    live.set(args.lobbyId, match);

    match.on('lobby_created', async (event) => {
      mpToLobby.set(event.mpId, args.lobbyId);
      await appendLobbyMpId(input.repo, input.audit, args.lobbyId, event.mpId);
      await input.affinity.bindMp(event.mpId, args.lobbyId);
      await persistAutorefSnapshot(args.lobbyId, match);
    });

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

      const riskTimer = setTimeout(() => {
        const snap = match.getSnapshot();
        if (snap.awaitingScoreApply) {
          log.warn('score.apply.timeout_risk', {
            ...base,
            awaitingScoreSince: snap.awaitingScoreSince,
            ageMs: 15_000,
          });
        }
      }, 15_000);

      try {
        // Ranking metric (edition / slot) is independent of Bancho MP scoremode.
        const slot = options.mappool.slots.find((row) =>
          (event.slot && row.slot === event.slot)
          || (event.beatmapId && row.beatmapId === String(event.beatmapId)));
        const rankingMetric = slot?.rankingMetric
          ?? options.rankingMetric
          ?? 'score';
        const fetched = await fetchLatestMapScores(input.osuFetcher, event.mpId, {
          beatmapId: event.beatmapId,
          winCondition: rankingMetric,
        });
        // Any WC: missing metric already 0 from fetch; DC / absent player → 0.
        const byId = new Map(fetched.map((row) => [row.osuId, row]));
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
        log.error('score.apply.fetch_failed', { ...base, error: String(error) });
        // Lib 20s timeout applies empty/DC zeros if fetch fails
      } finally {
        clearTimeout(riskTimer);
      }
    });

    match.on('score', async (score) => {
      try {
        await patchLobbyDraftScore(input.repo, input.audit, args.lobbyId, {
          red: score.red,
          blue: score.blue,
        });
      } catch {
        // Draft may not exist yet for pure qualifier paths
      }
      try {
        await persistAutorefMapScores(input.repo, input.audit, args.lobbyId, {
          mapScores: score.mapScores,
          slot: score.slot,
          beatmapId: score.beatmapId,
          red: score.red,
          blue: score.blue,
        });
      } catch {
        // Best-effort persistence
      }
      await persistAutorefSnapshot(args.lobbyId, match);
    });

    match.on('forfeit', async (event) => {
      try {
        const lobby = await input.repo.getLobby(args.lobbyId);
        const settings = lobby?.settings && typeof lobby.settings === 'object'
          ? lobby.settings as Record<string, unknown>
          : {};
        if (event.both) {
          await forfeitLobby(input.repo, input.audit, args.lobbyId, { side: 'home' });
          return;
        }
        if (event.side === 'red') {
          const blue = typeof settings.blue_team_id === 'number' ? settings.blue_team_id : undefined;
          if (blue) await forfeitLobby(input.repo, input.audit, args.lobbyId, { winner_team_id: blue });
          else await forfeitLobby(input.repo, input.audit, args.lobbyId, { side: 'home' });
        } else if (event.side === 'blue') {
          const red = typeof settings.red_team_id === 'number' ? settings.red_team_id : undefined;
          if (red) await forfeitLobby(input.repo, input.audit, args.lobbyId, { winner_team_id: red });
          else await forfeitLobby(input.repo, input.audit, args.lobbyId, { side: 'away' });
        }
      } catch {
        // Persist best-effort; FSM already closed lobby
      }
    });

    match.on('finished', async () => {
      try {
        await input.repo.patchLobby(args.lobbyId, {
          status: 'finished',
          endedAt: new Date(),
        });
        await input.repo.patchLobbySettings(args.lobbyId, {
          finished_at: new Date().toISOString(),
        });
      } catch {
        // Status best-effort
      }
      try {
        if (options.rules.format === 'qualifier' || options.rules.format === 'play_all') {
          const seedsByOsuId: Record<string, number> = {};
          for (const team of [options.teams.red, options.teams.blue]) {
            const seed = team?.seed ?? Number.MAX_SAFE_INTEGER;
            for (const player of team?.players ?? []) {
              seedsByOsuId[player.osuId] = seed;
            }
          }
          const lobby = await input.repo.getLobby(args.lobbyId);
          const settings = lobby?.settings && typeof lobby.settings === 'object'
            ? lobby.settings as Record<string, unknown>
            : {};
          const editionAdvancement = advancementSettingsSchema.safeParse(
            settings.advancement
              ?? (typeof settings.match_rules === 'object' && settings.match_rules
                ? (settings.match_rules as Record<string, unknown>).advancement
                : undefined),
          );
          await finalizeQualifierStandings(input.repo, input.audit, args.lobbyId, {
            advancement: editionAdvancement.success ? editionAdvancement.data : undefined,
            seedsByOsuId,
          });
        }
      } catch {
        // Standings best-effort
      }
      await persistAutorefSnapshot(args.lobbyId, match);
      const state = match.getState();
      await releaseLobby(args.lobbyId, state.mpId);
    });

    await match.start();
    return match;
  }

  async function handleIrcCommand(command: BanchoIrcCommand): Promise<Record<string, unknown>> {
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
        await releaseLobby(command.lobby_id);
        return { ok: true, channel };
      }
      case 'inspect_ready': {
        if (!channel) throw new Error('Lobby has no Bancho channel');
        const inspected = await irc.inspectLobbyReady(channel);
        return { ok: true, channel, ...inspected };
      }
      case 'set_map': {
        if (!channel) throw new Error('Lobby has no Bancho channel');
        await irc.setMap(channel, String(command.payload.beatmap_id ?? ''), 
          Array.isArray(command.payload.mods) ? command.payload.mods.map(String) : undefined);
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
        }
        const match = await startMatch({ lobbyId: command.lobby_id, payload });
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
          await releaseLobby(command.lobby_id);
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
          lobby.status === 'forfeit'
        ) {
          return { ok: true, resumed: false, reason: 'not_auto_or_closed' };
        }
        const mpId = typeof lobby.externalId === 'string' && lobby.externalId
          ? String(lobby.externalId).replace(/^#?mp_?/i, '')
          : typeof settings.osuLobbyId === 'string'
            ? String(settings.osuLobbyId)
            : undefined;
        const result = matchRow?.result && typeof matchRow.result === 'object'
          ? matchRow.result as Record<string, unknown>
          : {};
        const rawSnap = settings.autoref_snapshot ?? result.autoref;
        const snapshot = rawSnap && typeof rawSnap === 'object'
          ? rawSnap as NonNullable<NonNullable<CreateMatchRefereeOptions['resume']>['snapshot']>
          : undefined;

        // Reattach existing MP when we have an id — never createMultiLobby on reclaim.
        const resume = mpId
          ? {
              mpId,
              channel: `#mp_${mpId}`,
              url: typeof settings.mp_url === 'string'
                ? settings.mp_url
                : typeof settings.osuLobbyUrl === 'string'
                  ? settings.osuLobbyUrl
                  : `https://osu.ppy.sh/mp/${mpId}`,
              snapshot,
            }
          : undefined;

        const match = await startMatch({
          lobbyId: command.lobby_id,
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
    async close() {
      for (const [lobbyId, match] of live) {
        try {
          await match.close();
        } catch {
          // ignore
        }
        live.delete(lobbyId);
      }
      // Shared broker sockets are closed by the broker, not by a single match host.
      if (input.irc) await input.irc.disconnect();
    },
  };
}

export { classicDraftPreset };
