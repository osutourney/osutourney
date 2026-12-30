import { storedAccuracyPercent } from '@osutourney/contracts/mod-score';
import type { Database } from '@osutourney/database';
import { bracketNodes, matchScores, matches, playerScores, rounds } from '@osutourney/database/competition';
import { phases } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { players, teams } from '@osutourney/database/roster';
import { divisions } from '@osutourney/database/tournament';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { computeTeamRecords, summarizeStars, type TeamRecord } from '../domain/summaries.js';
import { summarizeDraftActions, isStatsRow } from '../domain/draft-stats.js';
import { slotLeaderboards, sortedSlots, summarizePlayers, summarizeTeamSlots } from '../domain/score-stats.js';
import {
  timesPlayed,
  roundsForEdition,
  type QualifierSeedRow,
  type QualifierSeedsResponse,
  asRecord,
  numeric,
  textValue,
  isQualifierSettings,
  collectDraftSources,
} from './stats-shared.js';
import type { RoundVisibility } from './round-visibility.js';

/** Numbers of an edition as staff see them. */
export class EditionStats {
  constructor(
    private readonly db: Database,
    private readonly visibility: RoundVisibility,
  ) {}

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
    const picks = await this.picksInRounds(await this.visibility.resolveSiteVisibleRoundIds(pool.edition_id, false));
    const maps = await this.db.select({
      beatmap_id: beatmaps.id,
      slot: beatmaps.slot,
      index: beatmaps.index,
      title: beatmaps.title,
    }).from(beatmaps).where(eq(beatmaps.mappool_id, mappoolId)).orderBy(beatmaps.index);
    return maps.map((map) => ({ ...map, picks: picks.get(map.beatmap_id) ?? 0 }));
  }

  /** Times each beatmap was played in matches of these rounds. */
  async picksInRounds(roundIds: number[]) {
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
}
