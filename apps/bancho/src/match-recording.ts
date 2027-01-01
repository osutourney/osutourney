/** What a match leaves behind while it is played: snapshots, scores, results and staff notices. */
import type {
  CreateMatchRefereeOptions, MatchReferee, RefereeEventMap,
} from '@osutourney/autoreferee';
import type { AuditWriter } from '@osutourney/audit';
import type { BanchoAffinityStore } from '@osutourney/bancho-bot';
import {
  appendLobbyMpId,
  fetchLatestMapScores,
  forfeitLobby,
  finalizeQualifierStandings,
  patchLobbyDraftScore,
  persistAutorefMapScores,
  settleLobbyResult,
  type BracketRepository,
  type CompetitionRepository,
  type OsuMatchFetcher,
} from '@osutourney/competition';
import { bestEffort, log, recordOf } from './host-support.js';
import { lobbyList, readLobbySettings } from '@osutourney/contracts/lobby-settings';

/** osu! may take some seconds to publish a finished game; the engine waits longer than all of these. */
const SCORE_RETRY_MS = [0, 2_000, 3_000, 5_000, 8_000, 12_000];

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

export type RecordingDeps = {
  repo: CompetitionRepository;
  brackets: BracketRepository;
  audit: AuditWriter;
  affinity: BanchoAffinityStore;
  osuFetcher?: OsuMatchFetcher;
  alertStaff?: (lobbyId: number, by: string) => Promise<void>;
};

export async function persistAutorefSnapshot(deps: RecordingDeps, lobbyId: number, match: MatchReferee) {
  await bestEffort('snapshot', lobbyId, async () => {
    const snap = match.getSnapshot();
    await deps.repo.patchLobbySettings(lobbyId, { autoref_snapshot: snap });
    const matchRow = await deps.repo.getMatchByLobby(lobbyId);
    if (!matchRow?.id) return;
    // Only its own key: the draft score of the same match is saved at the same time.
    await deps.repo.mergeMatchResult(matchRow.id, { autoref: snap });
  });
}

/** Who stopped or restarted the bot, for disputes and for the dashboard to refresh. */
async function recordPanic(deps: RecordingDeps, lobbyId: number, action: string, by: string) {
  const editionId = (await deps.repo.getLobby(lobbyId))?.edition_id;
  await deps.audit({
    action,
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: { by },
    metadata: { room: `lobby:${lobbyId}`, lobby_id: lobbyId, edition_id: editionId },
  });
}

/**
 * Follows a match before it starts. Returns how to read a map that ended while nobody listened.
 */
export async function recordMatch(deps: RecordingDeps, context: {
  lobbyId: number;
  match: MatchReferee;
  options: CreateMatchRefereeOptions;
  resume: CreateMatchRefereeOptions['resume'];
  roomCreated(mpId: string): void;
  release(mpId: string | undefined): Promise<void>;
}): Promise<() => Promise<void>> {
  const { lobbyId, match, options, resume } = context;
  // Saved with the lobby: after a restart, a map already counted must not count again.
  const saved = lobbyList((await deps.repo.getLobby(lobbyId))?.settings, 'autoref_counted_games');
  const countedGameIds = new Set<string>(resume && Array.isArray(saved) ? saved.map(String) : []);

  /** Reads the end of a map Bancho announced while nobody was listening. */
  const catchUp = () => bestEffort('catch_up', lobbyId, async () => {
    const snap = match.getSnapshot();
    const mpId = match.getState().mpId;
    if (!deps.osuFetcher || !mpId || snap.mapInProgress !== true) return;
    const beatmapId = options.mappool.slots.find((row) => row.slot === snap.currentSlot)?.beatmapId;
    if (!beatmapId) return;
    const finished = await fetchLatestMapScores(deps.osuFetcher, mpId, { beatmapId, countedGameIds });
    if (finished.length) await match.dispatch({ type: 'map.finished' });
  });

  match.on('hold', async ({ by }) => {
    await bestEffort('panic', lobbyId, async () => {
      await deps.repo.patchLobbySettings(lobbyId, { autoref_panic: { by, at: new Date().toISOString() } });
      await recordPanic(deps, lobbyId, 'lobby.autoreferee-panic', by);
    });
    await bestEffort('alert_staff', lobbyId, async () => deps.alertStaff?.(lobbyId, by));
  });

  match.on('release', async ({ by }) => {
    await bestEffort('release_panic', lobbyId, async () => {
      await deps.repo.patchLobbySettings(lobbyId, { autoref_panic: null });
      await recordPanic(deps, lobbyId, 'lobby.autoreferee-resume', by);
    });
    await catchUp();
  });

  match.on('error', ({ message, cause }) => {
    log.warn('referee.error', { lobbyId: lobbyId, message, error: String(cause) });
  });

  match.on('lobby_created', async (event) => {
    context.roomCreated(event.mpId);
    await appendLobbyMpId(deps.repo, deps.audit, lobbyId, event.mpId);
    await deps.affinity.bindMp(event.mpId, lobbyId);
    await persistAutorefSnapshot(deps, lobbyId, match);
  });

  match.on('announce', ({ message }) => log.info('referee.announce', { lobbyId: lobbyId, message }));

  match.on('phase', async () => {
    await persistAutorefSnapshot(deps, lobbyId, match);
  });

  match.on('map_finished', async (event) => {
    const base = {
      lobbyId: lobbyId,
      mpId: event.mpId,
      beatmapId: event.beatmapId,
      slot: event.slot,
    };
    log.info('map_finished', base);
    await persistAutorefSnapshot(deps, lobbyId, match);

    if (!deps.osuFetcher) {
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
      const fetched = await fetchPublishedScores(deps.osuFetcher, event.mpId, {
        beatmapId: event.beatmapId,
        winCondition: rankingMetric,
        countedGameIds,
      });
      if (!fetched.length) log.warn('score.apply.not_published', base);
      for (const row of fetched) countedGameIds.add(row.gameId);
      await bestEffort('counted_games', lobbyId, async () =>
        deps.repo.patchLobbySettings(lobbyId, { autoref_counted_games: [...countedGameIds] }));
      // Any WC: missing metric already 0 from fetch; DC / absent player → 0.
      const byId = new Map(fetched.map(({ gameId: _gameId, ...row }) => [row.osuId, row]));
      for (const osuId of event.disconnectedOsuIds) {
        if (!byId.has(osuId)) {
          byId.set(osuId, { osuId, score: 0, mods: [] });
        } else if (options.rules.format === 'team_match') {
          byId.set(osuId, { ...byId.get(osuId)!, score: 0 });
        }
      }
      const played = fetched[0];
      await match.dispatch({
        type: 'score.apply',
        game: played && { id: played.gameId, startedAt: played.startedAt, finishedAt: played.finishedAt },
        scores: [...byId.values()].map((row) => ({
          osuId: row.osuId,
          score: row.score,
          mods: row.mods,
          username: row.username,
          team: row.team,
          accuracy: row.accuracy,
          maxCombo: row.maxCombo,
          statistics: row.statistics,
        })),
      });
      log.info('score.apply.applied', { ...base, scores: byId.size });
      await persistAutorefSnapshot(deps, lobbyId, match);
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
    await bestEffort('draft_score', lobbyId, () =>
      patchLobbyDraftScore(deps.repo, deps.audit, lobbyId, {
        red: score.red,
        blue: score.blue,
      }),
    );
    await bestEffort('map_scores', lobbyId, () =>
      persistAutorefMapScores(deps.repo, deps.audit, lobbyId, {
        mapScores: score.mapScores,
        slot: score.slot,
        beatmapId: score.beatmapId,
        game: score.game,
        red: score.red,
        blue: score.blue,
      }),
    );
    await persistAutorefSnapshot(deps, lobbyId, match);
  };

  let forfeited = false;
  match.on('forfeit', (event) => {
    forfeited = true;
    // In the same queue as the scores: `finished` comes right after and must see the outcome.
    savingScores = savingScores.then(() => bestEffort('forfeit', lobbyId, async () => {
      const settings = readLobbySettings((await deps.repo.getLobby(lobbyId))?.settings);
      const forfeit = (outcome: Parameters<typeof forfeitLobby>[3]) =>
        forfeitLobby(deps.repo, deps.audit, lobbyId, outcome, undefined, deps.brackets);
      // Nobody came: the better seed goes through, as the referee announces in the room.
      const seeds = options.teams;
      const worseSeed = () => ((seeds.red?.seed ?? 999) <= (seeds.blue?.seed ?? 999) ? 'blue' : 'red');
      const loser = event.both ? worseSeed() : event.side;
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
    await bestEffort('finish_status', lobbyId, async () => {
      if (!forfeited) await deps.repo.patchLobby(lobbyId, { status: 'finished', endedAt: new Date() });
      await deps.repo.patchLobbySettings(lobbyId, { finished_at: new Date().toISOString() });
    });
    if (options.rules.format === 'qualifier' || options.rules.format === 'play_all') {
      await bestEffort('standings', lobbyId, async () => {
        await finalizeQualifierStandings(deps.repo, deps.audit, lobbyId);
      });
    } else if (!forfeited) {
      await bestEffort('result', lobbyId, async () => {
        const outcome = await settleLobbyResult(deps.repo, deps.brackets, deps.audit, lobbyId);
        log.info('result', { lobbyId: lobbyId, advanced: outcome.advanced });
      });
    }
    await persistAutorefSnapshot(deps, lobbyId, match);
    const state = match.getState();
    await context.release(state.mpId);
  });
  return catchUp;
}
