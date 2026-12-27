import { DomainError } from '@osutourney/domain-kit';
import {
  canViewRoundStatsOnSite,
  isRoundActive,
  isRoundStatsPublic,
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

/** A played map has one row per team. */
const timesPlayed = sql<number>`count(distinct (${matchScores.match_id}, ${matchScores.index})) filter (where ${matchScores.id} is not null)`;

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
export { exportEditionSeeds, seedsToCsv } from './export-seeds.js';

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
  round_id: number;
  round_name: string;
  top_n: number | null;
};

export type QualifierSeedsResponse = {
  edition_id: number;
  round_id: number | null;
  /** `closed`: staff ended the round without waiting for every team. */
  rounds: Array<{ id: number; name: string; has_results: boolean; final: boolean; closed: boolean }>;
  rows: QualifierSeedRow[];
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

  /** Record between two teams on the public site: rounds that are on and with public stats. */
  async siteH2h(teamA: number, teamB: number) {
    const rows = await this.db.select({
      id: matches.id,
      home_team_id: matches.home_team_id,
      away_team_id: matches.away_team_id,
      winner_team_id: matches.winner_team_id,
      settings: rounds.settings,
    }).from(matches).innerJoin(rounds, eq(rounds.id, matches.round_id)).where(or(
      and(eq(matches.home_team_id, teamA), eq(matches.away_team_id, teamB)),
      and(eq(matches.home_team_id, teamB), eq(matches.away_team_id, teamA)),
    )).orderBy(
      sql`${matches.endedAt} desc nulls last`,
      sql`${matches.scheduledAt} desc nulls last`,
      desc(matches.createdAt),
    );
    const visible = rows.filter((row) => isRoundActive(row.settings)
      && isRoundStatsPublic(asRecord(row.settings).statsVisibility));
    return countHeadToHeadWins(visible, teamA, teamB);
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
   * Staff-facing qualifier leaderboard: the seeds computed for the whole round
   * (`rounds.settings.qualifier`), one row per team.
   */
  async editionQualifierSeeds(editionId: number, roundId?: number): Promise<QualifierSeedsResponse> {
    const [roundRows, playerRows, teamRows] = await Promise.all([
      this.db.select({ id: rounds.id, name: rounds.name, settings: rounds.settings })
        .from(rounds)
        .innerJoin(divisions, eq(rounds.division_id, divisions.id))
        .where(eq(divisions.edition_id, editionId))
        .orderBy(rounds.index, rounds.id),
      this.db.select({ id: players.id, osu_id: users.osuId, username: users.username })
        .from(players)
        .innerJoin(users, eq(players.user_id, users.id))
        .where(eq(players.edition_id, editionId)),
      this.db.select({ id: teams.id, name: teams.name, seed: teams.seed })
        .from(teams).where(eq(teams.edition_id, editionId)),
    ]);
    const teamById = new Map(teamRows.map((row) => [row.id, row]));
    const playerByOsu = new Map(playerRows.map((row) => [row.osu_id, row]));
    const qualifiers = roundRows
      .filter((round) => isQualifierSettings(asRecord(round.settings)))
      .map((round) => ({ ...round, result: asRecord(asRecord(round.settings).qualifier) }));

    const rows = qualifiers
      .filter((round) => roundId == null || round.id === roundId)
      .flatMap((round) => (Array.isArray(round.result.standings) ? round.result.standings : [])
        .map((raw): QualifierSeedRow => {
          const row = asRecord(raw);
          const teamId = numeric(row.teamId);
          const osuId = textValue(row.osuId);
          const team = teamId != null ? teamById.get(teamId) : undefined;
          const player = osuId ? playerByOsu.get(osuId) : undefined;
          return {
            id: `${round.id}:${teamId ?? osuId}`,
            rank: numeric(row.rank) ?? 0,
            seed: team?.seed ?? null,
            score: numeric(row.score) ?? 0,
            advances: row.advances === true,
            provisional: round.result.final !== true,
            team_id: teamId,
            team_name: team?.name ?? null,
            player_id: player?.id ?? null,
            osu_id: osuId,
            username: player?.username ?? null,
            maps_played: numeric(row.mapsPlayed) ?? 0,
            round_id: round.id,
            round_name: round.name,
            top_n: numeric(round.result.topN),
          };
        }));

    return {
      edition_id: editionId,
      round_id: roundId ?? null,
      rounds: qualifiers.map(({ id, name, result }) => ({
        id,
        name,
        has_results: Array.isArray(result.standings) && result.standings.length > 0,
        final: result.final === true,
        closed: result.closed === true,
      })),
      rows,
    };
  }

  /** Without `includeHidden`: published pools only, and picks of rounds with public stats. */
  async mappoolPickCounts(mappoolId: number, includeHidden = false) {
    if (!includeHidden) return this.siteMappoolPickCounts(mappoolId);
    const maps = await this.db.select({
      beatmap_id: beatmaps.id,
      slot: beatmaps.slot,
      index: beatmaps.index,
      title: beatmaps.title,
      picks: timesPlayed,
    }).from(beatmaps)
      .innerJoin(mappools, eq(mappools.id, beatmaps.mappool_id))
      .leftJoin(matchScores, eq(matchScores.beatmap_id, beatmaps.id))
      .where(eq(beatmaps.mappool_id, mappoolId))
      .groupBy(beatmaps.id)
      .orderBy(beatmaps.index);
    return maps.map((map) => ({ ...map, picks: Number(map.picks) }));
  }

  private async siteMappoolPickCounts(mappoolId: number) {
    const [pool] = await this.db.select({ edition_id: mappools.edition_id }).from(mappools)
      .where(and(eq(mappools.id, mappoolId), eq(mappools.published, true)));
    if (!pool?.edition_id) return [];
    const picks = await this.picksInRounds(await this.resolveSiteVisibleRoundIds(pool.edition_id, false));
    const maps = await this.db.select({
      beatmap_id: beatmaps.id,
      slot: beatmaps.slot,
      index: beatmaps.index,
      title: beatmaps.title,
    }).from(beatmaps).where(eq(beatmaps.mappool_id, mappoolId)).orderBy(beatmaps.index);
    return maps.map((map) => ({ ...map, picks: picks.get(map.beatmap_id) ?? 0 }));
  }

  /** Times each beatmap was played in matches of these rounds. */
  private async picksInRounds(roundIds: number[]) {
    if (!roundIds.length) return new Map<number, number>();
    const rows = await this.db.select({ beatmap_id: matchScores.beatmap_id, picks: timesPlayed })
      .from(matchScores)
      .innerJoin(matches, eq(matches.id, matchScores.match_id))
      .where(inArray(matches.round_id, roundIds))
      .groupBy(matchScores.beatmap_id);
    return new Map(rows.flatMap((row) => row.beatmap_id == null ? [] : [[row.beatmap_id, Number(row.picks)] as const]));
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
      picks: timesPlayed,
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
        star: sql<number | null>`coalesce(${beatmaps.starRatingMods}, ${beatmaps.starRating})`,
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

  /** Rounds for the public stats picker; the ones turned off are only for `manageAll`. */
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

    return rows.filter((row) => viewerHasManageAll || isRoundActive(row.settings)).map((row) => {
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
    const [rows, picks] = await Promise.all([
      this.db.select({
        mappool_id: beatmaps.mappool_id,
        beatmap_id: beatmaps.id,
        slot: beatmaps.slot,
      }).from(beatmaps).where(inArray(beatmaps.mappool_id, ids)),
      this.picksInRounds(visibleRoundIds),
    ]);
    return rows.map((row) => ({ ...row, picks: picks.get(row.beatmap_id) ?? 0 }));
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
