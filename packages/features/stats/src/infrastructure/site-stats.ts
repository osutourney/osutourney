import { storedAccuracyPercent } from '@osutourney/contracts/mod-score';
import type { Database } from '@osutourney/database';
import { matchScores, matches, playerScores, rounds } from '@osutourney/database/competition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { players, teams } from '@osutourney/database/roster';
import { and, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { isStatsRow } from '../domain/draft-stats.js';
import { rankRoundMvp } from '../domain/mvp.js';
import { slotLeaderboards, sortedSlots, summarizePlayers, summarizeTeamSlots } from '../domain/score-stats.js';
import { SiteStatsVisibilityError, asRecord, numeric } from './stats-shared.js';
import type { RoundVisibility } from './round-visibility.js';
import type { EditionStats } from './edition-stats.js';

/** What the public site shows of an edition, visible rounds only. */
export class SiteStats {
  constructor(
    private readonly db: Database,
    private readonly visibility: RoundVisibility,
    private readonly edition: EditionStats,
  ) {}

  async siteEditionOverview(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ) {
    const visibleRoundIds = await this.visibility.resolveSiteVisibleRoundIds(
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
    const visibleRoundIds = await this.visibility.resolveSiteVisibleRoundIds(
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
    const visibleRoundIds = await this.visibility.resolveSiteVisibleRoundIds(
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
      this.edition.picksInRounds(visibleRoundIds),
    ]);
    return rows.map((row) => ({ ...row, picks: picks.get(row.beatmap_id) ?? 0 }));
  }

  async siteScoreStats(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ) {
    const visibleRoundIds = await this.visibility.resolveSiteVisibleRoundIds(
      editionId, viewerHasManageAll, roundId,
    );
    if (visibleRoundIds.length === 0) {
      return { slots: [] as string[], teams: [], players: [], leaderboards: {} };
    }
    if (visibleRoundIds.length === 1) {
      return this.edition.scoreStats(editionId, visibleRoundIds[0]);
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
    const meta = await this.visibility.siteRoundStatsMeta(editionId, viewerHasManageAll);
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
