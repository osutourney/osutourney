import { DomainError } from '@osutourney/domain-kit';
import {
  canViewRoundStatsOnSite,
  normalizeRoundStatsVisibility,
  storedAccuracyPercent,
  type RoundStatsVisibility,
} from '@osutourney/contracts';
import {
  beatmaps,
  bracketNodes,
  divisions,
  lobbies,
  matchScores,
  matches,
  mappools,
  phases,
  playerScores,
  players,
  rounds,
  teams,
  users,
  type Database,
} from '@osutourney/database';
import { and, count, desc, eq, inArray, or, sql } from 'drizzle-orm';

function roundsForEdition(editionId: number) {
  return or(eq(divisions.edition_id, editionId), eq(phases.edition_id, editionId));
}

import { computeTeamRecords, summarizeStars, type TeamRecord } from './summaries.js';

import { summarizeDraftActions, isStatsRow, type DraftActionSource } from './draft-stats.js';
import { rankRoundMvp } from './mvp.js';
import { slotLeaderboards, sortedSlots, summarizePlayers, summarizeTeamSlots } from './score-stats.js';

export * from './summaries.js';
export * from './score-stats.js';
export * from './draft-stats.js';
export * from './mvp.js';

export type SiteRoundStatsMeta = {
  id: number;
  name: string;
  index: number;
  divisionId: number | null;
  statsVisibility: RoundStatsVisibility;
  visible: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
};

/** Private and missing rounds are both reported as 404 so visibility never leaks. */
export class SiteStatsVisibilityError extends DomainError {
  constructor(message: string, code: 'ROUND_NOT_FOUND' | 'ROUND_PRIVATE' = 'ROUND_PRIVATE') {
    super(message, 'not_found', code);
    this.name = 'SiteStatsVisibilityError';
  }
}

export {
  exportEditionPlayers,
  exportEditionStats,
  exportEditionTeams,
} from './export-edition.js';

export type HeadToHeadMatch = {
  id?: number;
  home_team_id: number | null;
  away_team_id: number | null;
  winner_team_id: number | null;
};

export function countHeadToHeadWins(rows: HeadToHeadMatch[], teamA: number, teamB: number) {
  const result = rows.reduce((result, row) => {
    if (row.winner_team_id === teamA) result.teamAWins += 1;
    if (row.winner_team_id === teamB) result.teamBWins += 1;
    if (!row.winner_team_id) result.draws += 1;
    result.matches += 1;
    return result;
  }, { teamA, teamB, teamAWins: 0, teamBWins: 0, draws: 0, matches: 0 });
  return { ...result, recentMatchIds: rows.flatMap((row) => row.id ? [row.id] : []).slice(0, 5) };
}

export type QualifierSeedRow = {
  id: string;
  rank: number;
  seed: number | null;
  score: number;
  advances: boolean;
  provisional: boolean;
  team_id: number | null;
  team_name: string | null;
  player_id: number | null;
  osu_id: string | null;
  username: string | null;
  maps_played: number;
  lobby_id: number;
  lobby_name: string;
  round_id: number | null;
  round_name: string | null;
  top_n: number | null;
  applied_at: string | null;
};

export type QualifierSeedsResponse = {
  edition_id: number;
  round_id: number | null;
  rounds: Array<{ id: number; name: string; has_results: boolean }>;
  rows: QualifierSeedRow[];
};

type StandingEntry = {
  osu_id: string | null;
  player_id: number | null;
  team_id: number | null;
  score: number;
  seed: number;
  rank: number;
  advances: boolean;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function numeric(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function textValue(value: unknown): string | null {
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function isQualifierSettings(settings: Record<string, unknown>) {
  return settings.format === 'qualifier' || settings.code === 'qualifiers' || settings.type === 'qualifiers';
}

type DraftMatchRow = { round_id: number | null; status: string; result: unknown; bracket_node_id: number | null };

const draftOf = (value: unknown): DraftActionSource | null => {
  const draft = asRecord(value);
  if (Object.keys(draft).length === 0) return null;
  const list = (entry: unknown) => (Array.isArray(entry) ? entry as DraftActionSource['picks'] : []);
  return { round_id: null, picks: list(draft.picks), bans: list(draft.bans), protects: list(draft.protects) };
};

/** One draft per async node (series draft) or per sync match; fully forfeited matches are skipped. */
export function collectDraftSources(
  matchRows: readonly DraftMatchRow[],
  nodeRows: ReadonlyArray<{ id: number; state: unknown }>,
): DraftActionSource[] {
  const seriesByNode = new Map(nodeRows.flatMap((node) => {
    const draft = draftOf(asRecord(asRecord(node.state).series_draft).draft);
    return draft ? [[node.id, draft] as const] : [];
  }));
  const sources: DraftActionSource[] = [];
  const seenNodes = new Set<number>();
  for (const match of matchRows) {
    const forfeit = match.status === 'forfeit' || asRecord(match.result).forfeit === true;
    const node = match.bracket_node_id;
    const series = node == null ? undefined : seriesByNode.get(node);
    if (node != null && series) {
      const nodeMatches = matchRows.filter((row) => row.bracket_node_id === node);
      if (seenNodes.has(node)) continue;
      seenNodes.add(node);
      if (nodeMatches.every((row) => row.status === 'forfeit' || asRecord(row.result).forfeit === true)) continue;
      sources.push({ ...series, round_id: match.round_id });
      continue;
    }
    if (forfeit) continue;
    const own = draftOf(asRecord(match.result).draft);
    if (own) sources.push({ ...own, round_id: match.round_id });
  }
  return sources;
}
export class StatsService {
  constructor(private readonly db: Database) {}

  async editionOverview(editionId: number) {
    const [teamCount, playerCount, roundCount, matchCount] = await Promise.all([
      this.db.select({ count: count() }).from(teams).where(eq(teams.edition_id, editionId)),
      this.db.select({ count: count() }).from(players).where(eq(players.edition_id, editionId)),
      this.db.select({ count: count() }).from(rounds)
        .leftJoin(phases, eq(rounds.phase_id, phases.id))
        .leftJoin(divisions, eq(rounds.division_id, divisions.id))
        .where(roundsForEdition(editionId)),
      this.db.select({ count: count() }).from(matches).where(eq(matches.edition_id, editionId)),
    ]);
    return {
      edition_id: editionId,
      teams: Number(teamCount[0]?.count ?? 0),
      players: Number(playerCount[0]?.count ?? 0),
      rounds: Number(roundCount[0]?.count ?? 0),
      matches: Number(matchCount[0]?.count ?? 0),
    };
  }

  async h2h(teamA: number, teamB: number) {
    const rows = await this.db.select({
      id: matches.id,
      home_team_id: matches.home_team_id,
      away_team_id: matches.away_team_id,
      winner_team_id: matches.winner_team_id,
    }).from(matches).where(or(
      and(eq(matches.home_team_id, teamA), eq(matches.away_team_id, teamB)),
      and(eq(matches.home_team_id, teamB), eq(matches.away_team_id, teamA)),
    )).orderBy(
      sql`${matches.endedAt} desc nulls last`,
      sql`${matches.scheduledAt} desc nulls last`,
      desc(matches.createdAt),
    );
    return countHeadToHeadWins(rows, teamA, teamB);
  }

  async editionLeaderboard(editionId: number) {
    const wins = sql<number>`count(${matches.id})`;
    const rows = await this.db.select({
      team_id: teams.id,
      name: teams.name,
      wins,
    }).from(teams)
      .leftJoin(matches, and(
        eq(matches.winner_team_id, teams.id),
        eq(matches.edition_id, editionId),
      ))
      .where(eq(teams.edition_id, editionId))
      .groupBy(teams.id)
      .orderBy(desc(wins), teams.name);
    return rows.map((row) => ({ ...row, wins: Number(row.wins) }));
  }

  async playerRegistrationCounts(editionId: number) {
    const rows = await this.db.select({
      status: players.status,
      count: count(),
    }).from(players)
      .where(eq(players.edition_id, editionId))
      .groupBy(players.status)
      .orderBy(players.status);
    return rows.map((row) => ({ ...row, count: Number(row.count) }));
  }

  /**
   * Staff-facing qualifier leaderboard. Reads the standings persisted by the
   * autoreferee host; when a lobby is still running, ranks the live totals.
   */
  async editionQualifierSeeds(editionId: number, roundId?: number): Promise<QualifierSeedsResponse> {
    const [lobbyRows, playerRows, teamRows] = await Promise.all([
      this.db.select({
        id: lobbies.id,
        name: lobbies.name,
        round_id: lobbies.round_id,
        settings: lobbies.settings,
        round_name: rounds.name,
        round_index: rounds.index,
        round_settings: rounds.settings,
      }).from(lobbies)
        .leftJoin(rounds, eq(lobbies.round_id, rounds.id))
        .where(eq(lobbies.edition_id, editionId)),
      this.db.select({
        id: players.id,
        team_id: players.team_id,
        rank: players.rank,
        osu_id: users.osuId,
        username: users.username,
      }).from(players)
        .innerJoin(users, eq(players.user_id, users.id))
        .where(eq(players.edition_id, editionId)),
      this.db.select({
        id: teams.id,
        name: teams.name,
        seed: teams.seed,
      }).from(teams).where(eq(teams.edition_id, editionId)),
    ]);

    const playerByOsu = new Map<string, typeof playerRows[number]>();
    const playerById = new Map(playerRows.map((row) => [row.id, row]));
    const teamById = new Map(teamRows.map((row) => [row.id, row]));
    for (const player of playerRows) {
      if (player.osu_id) playerByOsu.set(player.osu_id, player);
    }

    const roundMap = new Map<number, {
      id: number; index: number; name: string; has_results: boolean;
    }>();

    for (const lobby of lobbyRows) {
      const settings = asRecord(lobby.settings);
      const hasResults = Array.isArray(settings.standings)
        || Object.keys(asRecord(settings.qualifier_totals)).length > 0
        || Array.isArray(settings.qualifier_maps);
      if (lobby.round_id == null) continue;
      if (!isQualifierSettings(asRecord(lobby.round_settings)) && !hasResults) continue;
      const existing = roundMap.get(lobby.round_id);
      roundMap.set(lobby.round_id, {
        id: lobby.round_id,
        index: lobby.round_index ?? Number.MAX_SAFE_INTEGER,
        name: lobby.round_name ?? `Round ${lobby.round_id}`,
        has_results: (existing?.has_results ?? false) || hasResults,
      });
    }

    const roundsOut = [...roundMap.values()]
      .sort((a, b) => a.index - b.index || a.id - b.id)
      .map(({ id, name, has_results }) => ({ id, name, has_results }));

    const relevant = lobbyRows.filter((lobby) => {
      if (roundId != null && lobby.round_id !== roundId) return false;
      const settings = asRecord(lobby.settings);
      return isQualifierSettings(asRecord(lobby.round_settings))
        || Array.isArray(settings.standings)
        || Object.keys(asRecord(settings.qualifier_totals)).length > 0
        || Array.isArray(settings.qualifier_maps);
    });

    const rows: QualifierSeedRow[] = [];

    for (const lobby of relevant) {
      const settings = asRecord(lobby.settings);
      const stored = Array.isArray(settings.standings) ? settings.standings : [];
      const totals = asRecord(settings.qualifier_totals);
      const matchRules = asRecord(settings.match_rules);
      const advancement = asRecord(settings.advancement ?? matchRules.advancement);
      const advancementResult = asRecord(settings.advancement_result);
      const topN = numeric(
        advancement.topN ?? advancement.top_n ?? advancementResult.topN ?? advancementResult.top_n,
      );
      const appliedAt = textValue(settings.advancement_applied_at ?? settings.advancementAppliedAt);

      const mapsByOsu = new Map<string, number>();
      const mapsByTeam = new Map<number, number>();
      for (const rawMap of Array.isArray(settings.qualifier_maps) ? settings.qualifier_maps : []) {
        const scores = asRecord(rawMap).scores;
        if (!Array.isArray(scores)) continue;
        for (const rawScore of scores) {
          const score = asRecord(rawScore);
          const osuId = textValue(score.osuId ?? score.osu_id);
          if (!osuId) continue;
          mapsByOsu.set(osuId, (mapsByOsu.get(osuId) ?? 0) + 1);
          const teamId = playerByOsu.get(osuId)?.team_id;
          if (teamId != null) mapsByTeam.set(teamId, (mapsByTeam.get(teamId) ?? 0) + 1);
        }
      }

      const entries: StandingEntry[] = [];
      const provisional = stored.length === 0;

      for (const rawStanding of stored) {
        const standing = asRecord(rawStanding);
        const osuId = textValue(standing.osuId ?? standing.osu_id);
        const playerId = numeric(standing.playerId ?? standing.player_id);
        const player = playerId != null ? playerById.get(playerId) : undefined;
        const resolvedPlayer = player ?? (osuId ? playerByOsu.get(osuId) : undefined);
        const teamId = numeric(standing.teamId ?? standing.team_id) ?? resolvedPlayer?.team_id ?? null;
        const team = teamId != null ? teamById.get(teamId) : undefined;
        entries.push({
          osu_id: osuId ?? resolvedPlayer?.osu_id ?? null,
          player_id: playerId ?? resolvedPlayer?.id ?? null,
          team_id: teamId,
          score: numeric(standing.score) ?? 0,
          seed: numeric(standing.seed) ?? team?.seed ?? resolvedPlayer?.rank ?? Number.MAX_SAFE_INTEGER,
          rank: numeric(standing.rank) ?? 0,
          advances: standing.advances === true,
        });
      }

      if (provisional) {
        for (const [osuId, value] of Object.entries(totals)) {
          const player = playerByOsu.get(osuId);
          const team = player?.team_id != null ? teamById.get(player.team_id) : undefined;
          entries.push({
            osu_id: osuId,
            player_id: player?.id ?? null,
            team_id: player?.team_id ?? null,
            score: numeric(value) ?? 0,
            seed: team?.seed ?? player?.rank ?? Number.MAX_SAFE_INTEGER,
            rank: 0,
            advances: false,
          });
        }
      }

      entries.sort((a, b) => {
        const rankA = a.rank || Number.MAX_SAFE_INTEGER;
        const rankB = b.rank || Number.MAX_SAFE_INTEGER;
        return rankA - rankB || b.score - a.score || a.seed - b.seed;
      });

      entries.forEach((entry, index) => {
        if (!entry.rank || entry.rank > entries.length) entry.rank = index + 1;
        if (provisional) entry.advances = topN != null && index < topN;
      });

      entries.forEach((entry, index) => {
        const player = entry.player_id != null
          ? playerById.get(entry.player_id)
          : entry.osu_id ? playerByOsu.get(entry.osu_id) : undefined;
        const team = entry.team_id != null ? teamById.get(entry.team_id) : undefined;
        rows.push({
          id: `${lobby.id}:${index}:${entry.osu_id ?? entry.team_id ?? 'row'}`,
          rank: entry.rank,
          seed: entry.seed >= Number.MAX_SAFE_INTEGER ? null : entry.seed,
          score: entry.score,
          advances: entry.advances,
          provisional,
          team_id: entry.team_id,
          team_name: team?.name ?? null,
          player_id: entry.player_id,
          osu_id: entry.osu_id,
          username: player?.username ?? null,
          maps_played: entry.osu_id
            ? mapsByOsu.get(entry.osu_id) ?? 0
            : entry.team_id != null ? mapsByTeam.get(entry.team_id) ?? 0 : 0,
          lobby_id: lobby.id,
          lobby_name: lobby.name,
          round_id: lobby.round_id,
          round_name: lobby.round_name,
          top_n: topN,
          applied_at: appliedAt,
        });
      });
    }

    return { edition_id: editionId, round_id: roundId ?? null, rounds: roundsOut, rows };
  }

  async mappoolPickCounts(mappoolId: number, includeHidden = false) {
    const maps = await this.db.select({
      beatmap_id: beatmaps.id,
      slot: beatmaps.slot,
      index: beatmaps.index,
      title: beatmaps.title,
      picks: sql<number>`count(${matchScores.id})`,
    }).from(beatmaps)
      .innerJoin(mappools, eq(mappools.id, beatmaps.mappool_id))
      .leftJoin(matchScores, eq(matchScores.beatmap_id, beatmaps.id))
      .where(includeHidden
        ? eq(beatmaps.mappool_id, mappoolId)
        : and(eq(beatmaps.mappool_id, mappoolId), eq(mappools.published, true)))
      .groupBy(beatmaps.id)
      .orderBy(beatmaps.index);
    return maps.map((map) => ({ ...map, picks: Number(map.picks) }));
  }

  async editionMappoolPickCounts(editionId: number, includeHidden = false) {
    const pools = await this.db.select({ id: mappools.id }).from(mappools)
      .where(includeHidden
        ? eq(mappools.edition_id, editionId)
        : and(eq(mappools.edition_id, editionId), eq(mappools.published, true)));
    if (pools.length === 0) return [];
    const ids = pools.map((pool) => pool.id);
    const rows = await this.db.select({
      mappool_id: beatmaps.mappool_id,
      beatmap_id: beatmaps.id,
      picks: sql<number>`count(${matchScores.id})`,
    }).from(beatmaps)
      .leftJoin(matchScores, eq(matchScores.beatmap_id, beatmaps.id))
      .where(inArray(beatmaps.mappool_id, ids))
      .groupBy(beatmaps.id);
    return rows.map((row) => ({ ...row, picks: Number(row.picks) }));
  }

  /** Win-loss record and current round for every team with a match in the edition. */
  async teamRecords(editionId: number): Promise<TeamRecord[]> {
    const matchRows = await this.db.select({
      round_id: matches.round_id,
      home_team_id: matches.home_team_id,
      away_team_id: matches.away_team_id,
      winner_team_id: matches.winner_team_id,
      status: matches.status,
    }).from(matches).where(eq(matches.edition_id, editionId));
    const roundIds = [...new Set(matchRows.flatMap((row) => (row.round_id == null ? [] : [row.round_id])))];
    const roundRows = roundIds.length === 0
      ? []
      : await this.db.select({ id: rounds.id, index: rounds.index, name: rounds.name })
        .from(rounds).where(inArray(rounds.id, roundIds));
    return computeTeamRecords(matchRows, roundRows);
  }

  /** Team and player score aggregates per mappool slot, for the Statistics views. */
  async scoreStats(editionId: number, roundId?: number) {
    const scope = roundId == null
      ? eq(matches.edition_id, editionId)
      : and(eq(matches.edition_id, editionId), eq(matches.round_id, roundId));
    const slotOf = (slot: string | null, index: number) => slot ?? `#${index + 1}`;
    const [teamRows, playerRows] = await Promise.all([
      this.db.select({
        team_id: matchScores.team_id,
        score: matchScores.score,
        index: matchScores.index,
        slot: beatmaps.slot,
        details: matchScores.details,
        match_status: matches.status,
        match_result: matches.result,
      }).from(matchScores)
        .innerJoin(matches, eq(matches.id, matchScores.match_id))
        .leftJoin(beatmaps, eq(beatmaps.id, matchScores.beatmap_id))
        .where(scope),
      this.db.select({
        player_id: playerScores.player_id,
        team_id: matchScores.team_id,
        score: playerScores.score,
        accuracy: playerScores.accuracy,
        index: matchScores.index,
        slot: beatmaps.slot,
        details: matchScores.details,
        match_status: matches.status,
        match_result: matches.result,
      }).from(playerScores)
        .innerJoin(matchScores, eq(matchScores.id, playerScores.match_score_id))
        .innerJoin(matches, eq(matches.id, matchScores.match_id))
        .leftJoin(beatmaps, eq(beatmaps.id, matchScores.beatmap_id))
        .where(scope),
    ]);

    // Every map counts for stats (even countsForMatch=false); only forfeited matches are dropped.
    const eligible = <T extends { match_status: string; match_result: unknown; details: unknown }>(row: T) =>
      isStatsRow({ match: { status: row.match_status, result: row.match_result }, details: row.details });
    const teamMapScores = teamRows.filter(eligible).flatMap((row) => (row.team_id == null
      ? []
      : [{ team_id: row.team_id, slot: slotOf(row.slot, row.index), score: row.score }]));
    const playerMapScores = playerRows.filter(eligible).map((row) => ({
      player_id: row.player_id,
      team_id: row.team_id,
      slot: slotOf(row.slot, row.index),
      score: row.score,
      accuracy: storedAccuracyPercent(row.accuracy),
    }));

    return {
      slots: sortedSlots([...teamMapScores, ...playerMapScores].map((row) => row.slot)),
      teams: summarizeTeamSlots(teamMapScores),
      players: summarizePlayers(playerMapScores),
      leaderboards: slotLeaderboards(playerMapScores),
    };
  }

  /**
   * Pick / ban / protect rates per slot and round from persisted drafts: sync matches keep theirs in
   * `matches.result.draft`, async series in `bracket_nodes.state.series_draft.draft` (one per node).
   * Forfeited matches are skipped.
   */
  async draftStats(editionId: number) {
    const [matchRows, beatmapRows] = await Promise.all([
      this.db.select({
        round_id: matches.round_id,
        status: matches.status,
        result: matches.result,
        bracket_node_id: matches.bracket_node_id,
      }).from(matches).where(eq(matches.edition_id, editionId)),
      this.db.select({ osu_id: beatmaps.osuBeatmapId, slot: beatmaps.slot })
        .from(beatmaps)
        .innerJoin(mappools, eq(mappools.id, beatmaps.mappool_id))
        .where(eq(mappools.edition_id, editionId)),
    ]);
    const nodeIds = [...new Set(matchRows.flatMap((row) => (row.bracket_node_id == null ? [] : [row.bracket_node_id])))];
    const nodeRows = nodeIds.length === 0
      ? []
      : await this.db.select({ id: bracketNodes.id, state: bracketNodes.state })
        .from(bracketNodes).where(inArray(bracketNodes.id, nodeIds));

    const slotByBeatmap = new Map(beatmapRows.flatMap((row) => (row.slot ? [[String(row.osu_id), row.slot] as const] : [])));
    return summarizeDraftActions(collectDraftSources(matchRows, nodeRows), slotByBeatmap);
  }

  /** Star average/range per mappool and per round (one pool can be reused across rounds). */
  async mappoolStarSummaries(editionId: number) {
    const [rows, roundRows] = await Promise.all([
      this.db.select({
        mappool_id: mappools.id,
        round_id: mappools.round_id,
        star: beatmaps.starRating,
      }).from(mappools)
        .leftJoin(beatmaps, eq(beatmaps.mappool_id, mappools.id))
        .where(eq(mappools.edition_id, editionId)),
      this.db.select({
        id: rounds.id,
        settings: rounds.settings,
      }).from(rounds)
        .leftJoin(phases, eq(rounds.phase_id, phases.id))
        .leftJoin(divisions, eq(rounds.division_id, divisions.id))
        .where(roundsForEdition(editionId)),
    ]);

    const byPool = new Map<number, { round_id: number | null; stars: Array<number | null> }>();
    for (const row of rows) {
      const pool = byPool.get(row.mappool_id) ?? { round_id: row.round_id, stars: [] };
      pool.stars.push(row.star);
      byPool.set(row.mappool_id, pool);
    }

    // Collect distinct mappool IDs per round from both round.settings.mappool_id and legacy mappools.round_id.
    const poolIdsByRound = new Map<number, Set<number>>();
    const addPoolToRound = (roundId: number, poolId: number) => {
      if (!byPool.has(poolId)) return;
      const set = poolIdsByRound.get(roundId) ?? new Set<number>();
      set.add(poolId);
      poolIdsByRound.set(roundId, set);
    };
    for (const round of roundRows) {
      const settings = asRecord(round.settings);
      const rawPoolId = settings.mappool_id ?? settings.mappoolId;
      const poolId = numeric(rawPoolId);
      if (poolId != null) addPoolToRound(round.id, poolId);
    }
    for (const [poolId, pool] of byPool.entries()) {
      if (pool.round_id != null) addPoolToRound(pool.round_id, poolId);
    }

    const byRound = new Map<number, Array<number | null>>();
    for (const [roundId, poolIds] of poolIdsByRound.entries()) {
      const stars: Array<number | null> = [];
      for (const poolId of poolIds) {
        const pool = byPool.get(poolId);
        if (pool) stars.push(...pool.stars);
      }
      byRound.set(roundId, stars);
    }

    return {
      mappools: [...byPool.entries()].map(([mappool_id, pool]) => ({
        mappool_id, ...summarizeStars(pool.stars),
      })),
      rounds: [...byRound.entries()].map(([round_id, stars]) => ({ round_id, ...summarizeStars(stars) })),
    };
  }

  /** Rounds for the public stats picker, with visibility metadata for the viewer. */
  async siteRoundStatsMeta(
    editionId: number,
    viewerHasManageAll: boolean,
  ): Promise<SiteRoundStatsMeta[]> {
    const rows = await this.db.select({
      id: rounds.id,
      name: rounds.name,
      index: rounds.index,
      division_id: rounds.division_id,
      settings: rounds.settings,
      startsAt: rounds.startsAt,
      endsAt: rounds.endsAt,
    }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(roundsForEdition(editionId))
      .orderBy(rounds.index, rounds.id);

    return rows.map((row) => {
      const settings = asRecord(row.settings);
      const statsVisibility = normalizeRoundStatsVisibility(settings.statsVisibility);
      return {
        id: row.id,
        name: row.name,
        index: row.index,
        divisionId: row.division_id,
        statsVisibility,
        visible: canViewRoundStatsOnSite(statsVisibility, viewerHasManageAll),
        startsAt: row.startsAt ?? null,
        endsAt: row.endsAt ?? null,
      };
    });
  }

  /**
   * Resolve which rounds may contribute to site stats for this viewer.
   * When `roundId` is set and not visible → throws SiteStatsVisibilityError.
   */
  async resolveSiteVisibleRoundIds(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ): Promise<number[]> {
    const meta = await this.siteRoundStatsMeta(editionId, viewerHasManageAll);
    if (roundId != null) {
      const target = meta.find((row) => row.id === roundId);
      if (!target) throw new SiteStatsVisibilityError('Round not found', 'ROUND_NOT_FOUND');
      if (!target.visible) {
        throw new SiteStatsVisibilityError('Round stats are private', 'ROUND_PRIVATE');
      }
      return [roundId];
    }
    return meta.filter((row) => row.visible).map((row) => row.id);
  }

  async siteEditionOverview(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ) {
    const visibleRoundIds = await this.resolveSiteVisibleRoundIds(
      editionId, viewerHasManageAll, roundId,
    );
    if (visibleRoundIds.length === 0) {
      return {
        edition_id: editionId,
        teams: 0,
        players: 0,
        rounds: 0,
        matches: 0,
        visible_round_ids: [] as number[],
      };
    }
    const matchScope = and(
      eq(matches.edition_id, editionId),
      inArray(matches.round_id, visibleRoundIds),
    );
    const [teamCount, playerCount, matchCount] = await Promise.all([
      this.db.select({ count: count() }).from(teams).where(eq(teams.edition_id, editionId)),
      this.db.select({ count: count() }).from(players).where(eq(players.edition_id, editionId)),
      this.db.select({ count: count() }).from(matches).where(matchScope),
    ]);
    return {
      edition_id: editionId,
      teams: Number(teamCount[0]?.count ?? 0),
      players: Number(playerCount[0]?.count ?? 0),
      rounds: visibleRoundIds.length,
      matches: Number(matchCount[0]?.count ?? 0),
      visible_round_ids: visibleRoundIds,
    };
  }

  async siteEditionLeaderboard(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ) {
    const visibleRoundIds = await this.resolveSiteVisibleRoundIds(
      editionId, viewerHasManageAll, roundId,
    );
    if (visibleRoundIds.length === 0) return [];
    const wins = sql<number>`count(${matches.id})`;
    const rows = await this.db.select({
      team_id: teams.id,
      name: teams.name,
      wins,
    }).from(teams)
      .leftJoin(matches, and(
        eq(matches.winner_team_id, teams.id),
        eq(matches.edition_id, editionId),
        inArray(matches.round_id, visibleRoundIds),
      ))
      .where(eq(teams.edition_id, editionId))
      .groupBy(teams.id)
      .orderBy(desc(wins), teams.name);
    return rows.map((row) => ({ ...row, wins: Number(row.wins) }));
  }

  async siteEditionMappoolPickCounts(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ) {
    const visibleRoundIds = await this.resolveSiteVisibleRoundIds(
      editionId, viewerHasManageAll, roundId,
    );
    if (visibleRoundIds.length === 0) return [];
    const visibleRoundRows = await this.db.select({ settings: rounds.settings })
      .from(rounds)
      .where(inArray(rounds.id, visibleRoundIds));
    const boundPoolIds = visibleRoundRows
      .map((row) => {
        const settings = asRecord(row.settings);
        return numeric(settings.mappool_id ?? settings.mappoolId);
      })
      .filter((id): id is number => id != null);

    const pools = await this.db.select({ id: mappools.id }).from(mappools)
      .where(and(
        eq(mappools.edition_id, editionId),
        eq(mappools.published, true),
        or(
          inArray(mappools.round_id, visibleRoundIds),
          ...(boundPoolIds.length > 0 ? [inArray(mappools.id, boundPoolIds)] : []),
          sql`${mappools.round_id} is null`,
        ),
      ));
    if (pools.length === 0) return [];
    const ids = pools.map((pool) => pool.id);
    const rows = await this.db.select({
      mappool_id: beatmaps.mappool_id,
      beatmap_id: beatmaps.id,
      slot: beatmaps.slot,
      picks: sql<number>`count(${matchScores.id})`,
    }).from(beatmaps)
      .leftJoin(matchScores, eq(matchScores.beatmap_id, beatmaps.id))
      .where(inArray(beatmaps.mappool_id, ids))
      .groupBy(beatmaps.id);
    return rows.map((row) => ({ ...row, picks: Number(row.picks) }));
  }

  async siteScoreStats(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ) {
    const visibleRoundIds = await this.resolveSiteVisibleRoundIds(
      editionId, viewerHasManageAll, roundId,
    );
    if (visibleRoundIds.length === 0) {
      return { slots: [] as string[], teams: [], players: [], leaderboards: {} };
    }
    if (visibleRoundIds.length === 1) {
      return this.scoreStats(editionId, visibleRoundIds[0]);
    }
    // Aggregate across visible rounds by reusing scoreStats per round and merging is heavy;
    // for multi-round site view, scope matches to the visible set.
    const scope = and(
      eq(matches.edition_id, editionId),
      inArray(matches.round_id, visibleRoundIds),
    );
    const slotOf = (slot: string | null, index: number) => slot ?? `#${index + 1}`;
    const [teamRows, playerRows] = await Promise.all([
      this.db.select({
        team_id: matchScores.team_id,
        score: matchScores.score,
        index: matchScores.index,
        slot: beatmaps.slot,
        details: matchScores.details,
        match_status: matches.status,
        match_result: matches.result,
      }).from(matchScores)
        .innerJoin(matches, eq(matches.id, matchScores.match_id))
        .leftJoin(beatmaps, eq(beatmaps.id, matchScores.beatmap_id))
        .where(scope),
      this.db.select({
        player_id: playerScores.player_id,
        team_id: matchScores.team_id,
        score: playerScores.score,
        accuracy: playerScores.accuracy,
        index: matchScores.index,
        slot: beatmaps.slot,
        details: matchScores.details,
        match_status: matches.status,
        match_result: matches.result,
      }).from(playerScores)
        .innerJoin(matchScores, eq(matchScores.id, playerScores.match_score_id))
        .innerJoin(matches, eq(matches.id, matchScores.match_id))
        .leftJoin(beatmaps, eq(beatmaps.id, matchScores.beatmap_id))
        .where(scope),
    ]);
    const eligible = <T extends { match_status: string; match_result: unknown; details: unknown }>(row: T) =>
      isStatsRow({ match: { status: row.match_status, result: row.match_result }, details: row.details });
    const teamMapScores = teamRows.filter(eligible).flatMap((row) => (row.team_id == null
      ? []
      : [{ team_id: row.team_id, slot: slotOf(row.slot, row.index), score: row.score }]));
    const playerMapScores = playerRows.filter(eligible).map((row) => ({
      player_id: row.player_id,
      team_id: row.team_id,
      slot: slotOf(row.slot, row.index),
      score: row.score,
      accuracy: storedAccuracyPercent(row.accuracy),
    }));
    return {
      slots: sortedSlots([...teamMapScores, ...playerMapScores].map((row) => row.slot)),
      teams: summarizeTeamSlots(teamMapScores),
      players: summarizePlayers(playerMapScores),
      leaderboards: slotLeaderboards(playerMapScores),
    };
  }

  /**
   * Per-round MVP (top 3) from playerScores for rounds visible to the viewer.
   * Optional `roundId` narrows to one round (404/private if not visible).
   */
  async siteEditionMvp(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ) {
    const meta = await this.siteRoundStatsMeta(editionId, viewerHasManageAll);
    const visible = meta.filter((row) => row.visible);
    const targets = roundId == null
      ? visible
      : (() => {
        const target = meta.find((row) => row.id === roundId);
        if (!target) throw new SiteStatsVisibilityError('Round not found', 'ROUND_NOT_FOUND');
        if (!target.visible) {
          throw new SiteStatsVisibilityError('Round stats are private', 'ROUND_PRIVATE');
        }
        return [target];
      })();

    if (targets.length === 0) {
      return { edition_id: editionId, rounds: [] as Array<Record<string, unknown>> };
    }

    const targetIds = targets.map((row) => row.id);
    const scoreRows = await this.db.select({
      round_id: matches.round_id,
      player_id: playerScores.player_id,
      team_id: matchScores.team_id,
      score: playerScores.score,
      accuracy: playerScores.accuracy,
      details: matchScores.details,
      match_status: matches.status,
      match_result: matches.result,
      username: users.username,
      team_name: teams.name,
    }).from(playerScores)
      .innerJoin(matchScores, eq(matchScores.id, playerScores.match_score_id))
      .innerJoin(matches, eq(matches.id, matchScores.match_id))
      .innerJoin(players, eq(players.id, playerScores.player_id))
      .leftJoin(users, eq(users.id, players.user_id))
      .leftJoin(teams, eq(teams.id, matchScores.team_id))
      .where(and(
        eq(matches.edition_id, editionId),
        inArray(matches.round_id, targetIds),
      ));

    const namesByPlayer = new Map<number, { username: string | null; team_name: string | null }>();
    const playsByRound = new Map<number, Array<{
      player_id: number;
      team_id: number | null;
      score: number;
      accuracy: number | null;
      countsForMatch?: boolean;
    }>>();

    for (const row of scoreRows) {
      if (row.round_id == null) continue;
      if (!isStatsRow({
        match: { status: row.match_status, result: row.match_result },
        details: row.details,
      })) continue;
      const details = asRecord(row.details);
      const countsForMatch = details.countsForMatch === false ? false : undefined;
      namesByPlayer.set(row.player_id, {
        username: row.username ?? null,
        team_name: row.team_name ?? null,
      });
      const list = playsByRound.get(row.round_id) ?? [];
      list.push({
        player_id: row.player_id,
        team_id: row.team_id,
        score: row.score,
        accuracy: storedAccuracyPercent(row.accuracy),
        countsForMatch,
      });
      playsByRound.set(row.round_id, list);
    }

    const weekLabel = (startsAt: Date | null) => {
      if (!startsAt) return null;
      const date = new Date(startsAt);
      if (Number.isNaN(date.getTime())) return null;
      // ISO week number for optional "Week N" grouping on the site.
      const tmp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
      const day = tmp.getUTCDay() || 7;
      tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
      const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
      const week = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
      return `Week ${week}`;
    };

    return {
      edition_id: editionId,
      rounds: targets.map((round) => {
        const standings = rankRoundMvp(playsByRound.get(round.id) ?? [], 3).map((row) => {
          const names = namesByPlayer.get(row.player_id);
          return {
            round_id: round.id,
            ...row,
            username: names?.username ?? null,
            team_name: names?.team_name ?? null,
          };
        });
        return {
          round_id: round.id,
          round_name: round.name,
          round_index: round.index,
          stats_visibility: round.statsVisibility,
          week_label: weekLabel(round.startsAt),
          standings,
        };
      }),
    };
  }
}
