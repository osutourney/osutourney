import { updateUser } from '@osutourney/identity';
import { createJobRun, updateJobRun } from '@osutourney/jobs';
import { randomUUID } from 'node:crypto';
import type { AuditRecorder } from '@osutourney/audit';
import { QUEUE_NAMES } from '@osutourney/contracts';
import {
  derivePlayerStats,
  readBadgeDates,
  readRosterRules,
  type RatingRow,
} from '@osutourney/contracts/roster-rules';
import { editions, players, teams, users, type DbPair } from '@osutourney/database';
import { asc, eq, sql } from 'drizzle-orm';
import type { OsuUserFetcher, OsuUserSnapshot } from './osu-user-fetcher.js';
import { asJson, RosterError, statsFrozen } from './roster-support.js';
import type { RosterTeams } from './roster-teams.js';

/** What osu! and staff say about a player: rank, performance and rating. */
export class PlayerProfiles {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly osuUsers: OsuUserFetcher | null = null,
    private readonly teams: RosterTeams,
  ) {}

  /** Staff/manual refresh of live osu! stats (rank, PP, cover, country). */
  async refreshPlayerFromOsu(playerId: number) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    const [user] = await this.db.dbRead.select().from(users).where(eq(users.id, player.user_id)).limit(1);
    if (!user?.osuId) throw new RosterError('Player has no linked osu! account', 'INVALID');
    const [edition] = await this.db.dbRead.select({ gamemode: editions.gamemode, settings: editions.settings })
      .from(editions).where(eq(editions.id, player.edition_id)).limit(1);
    const updated = await this.enrichPlayerFromOsu(player.id, player.user_id, user.osuId, edition);
    if (!updated) throw new RosterError('osu! profile could not be refreshed', 'UPSTREAM');
    return updated;
  }

  /** Registers the job that reads every player of the edition from osu! again. */
  async enqueueRefreshStats(
    edition_id: number,
    queue: { add: (name: string, data: unknown, options?: { jobId?: string }) => Promise<{ id?: string }> },
  ) {
    const [edition] = await this.db.dbRead.select({ settings: editions.settings })
      .from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (statsFrozen(readRosterRules(edition.settings))) {
      throw new RosterError('The stats of this edition are frozen', 'STATS_FROZEN');
    }
    const event_id = randomUUID();
    const [run] = await createJobRun(this.db.dbWrite, {
      jobName: QUEUE_NAMES.rosterRefreshStats,
      status: 'queued',
      input: { edition_id, event_id },
      output: { total: 0, done: 0, failed: 0 },
    });
    if (!run) throw new RosterError('Job run could not be created');
    const payload = { event_id, edition_id, job_run_id: run.id };
    await queue.add(QUEUE_NAMES.rosterRefreshStats, payload, { jobId: event_id });
    await this.audit({
      action: 'player.refresh_stats.enqueue', entityType: 'edition', entityId: String(edition_id), after: payload,
    });
    return run;
  }

  /** Worker entry: one player at a time, slowly enough for the osu! API limit. */
  async runRefreshStats(edition_id: number, options: { job_run_id: number; delayMs?: number }) {
    const [edition] = await this.db.dbRead.select({ gamemode: editions.gamemode, settings: editions.settings })
      .from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (!this.osuUsers) throw new RosterError('The osu! API is not configured', 'UPSTREAM');
    const rows = await this.db.dbRead.select({ id: players.id, user_id: players.user_id, osuId: users.osuId })
      .from(players).innerJoin(users, eq(players.user_id, users.id))
      .where(eq(players.edition_id, edition_id)).orderBy(asc(players.id));
    const progress = { total: rows.length, done: 0, failed: 0 };
    for (const row of rows) {
      const updated = await this.enrichPlayerFromOsu(row.id, row.user_id, row.osuId, edition);
      if (!updated) progress.failed += 1;
      progress.done += 1;
      if (progress.done % 25 === 0) {
        await updateJobRun(this.db.dbWrite, options.job_run_id, { output: progress });
      }
      if (progress.done < rows.length) await new Promise((resolve) => setTimeout(resolve, options.delayMs ?? 1_000));
    }
    await this.audit({
      action: 'player.refresh_stats.complete', entityType: 'edition', entityId: String(edition_id),
      after: progress, metadata: { edition_id },
    });
    return progress;
  }

  /** Works out BWS and tier of every player again, from what is stored, after the rules change. */
  async recalculateStats(edition_id: number): Promise<{ changed: number }> {
    const [edition] = await this.db.dbRead.select({ settings: editions.settings })
      .from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const rules = readRosterRules(edition.settings);
    const rows = await this.db.dbRead.select().from(players).where(eq(players.edition_id, edition_id));
    let changed = 0;
    await this.db.dbWrite.transaction(async (tx) => {
      for (const row of rows) {
        const next = derivePlayerStats(rules, row);
        if (next.bws === row.bws && next.tier === row.tier) continue;
        await tx.update(players).set({ ...next, updatedAt: new Date() }).where(eq(players.id, row.id));
        changed += 1;
      }
    });
    if (changed > 0) {
      await this.audit({
        action: 'player.recalculate_stats', entityType: 'edition', entityId: String(edition_id),
        after: { changed }, metadata: { edition_id },
      });
    }
    return { changed };
  }

  /** Loads external ratings by osu! id or username; returns the names that nobody has here. */
  async importRatings(edition_id: number, rows: readonly RatingRow[]): Promise<{ updated: number; notFound: string[] }> {
    const [edition] = await this.db.dbRead.select({ settings: editions.settings })
      .from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const rules = readRosterRules(edition.settings);
    const list = await this.teams.listPlayers(edition_id);
    const byKey = new Map<string, (typeof list)[number]>();
    // osu! ids go last: a name made of digits never hides the id of another player.
    for (const row of list) if (row.username) byKey.set(row.username.toLowerCase(), row);
    for (const row of list) if (row.osuUsername) byKey.set(row.osuUsername.toLowerCase(), row);
    for (const row of list) if (row.osuId) byKey.set(row.osuId, row);
    const notFound: string[] = [];
    const ratings = new Map<number, { row: (typeof list)[number]; rating: number }>();
    for (const { player, rating } of rows) {
      const row = byKey.get(player.toLowerCase());
      if (row) ratings.set(row.id, { row, rating });
      else notFound.push(player);
    }
    await this.db.dbWrite.transaction(async (tx) => {
      for (const { row, rating } of ratings.values()) {
        await tx.update(players)
          .set({ rating, ...derivePlayerStats(rules, { ...row, rating }), updatedAt: new Date() })
          .where(eq(players.id, row.id));
      }
    });
    await this.audit({
      action: 'player.import_ratings', entityType: 'edition', entityId: String(edition_id),
      after: { updated: ratings.size, notFound: notFound.length }, metadata: { edition_id },
    });
    return { updated: ratings.size, notFound };
  }

  /**
   * Pull live osu! stats into the player row (+ user cover/avatar when possible). Once the
   * edition freezes them, rank, PP and badges stay as they are for players who have a rank.
   */
  async enrichPlayerFromOsu(
    playerId: number,
    userId: number,
    osuId: string | null | undefined,
    edition: { gamemode: string | null; settings: unknown } | undefined,
  ) {
    if (!this.osuUsers || !osuId) return null;
    let snap: OsuUserSnapshot | null = null;
    try {
      snap = await this.osuUsers.lookupUser(osuId, edition?.gamemode ?? 'osu');
    } catch {
      return null;
    }
    if (!snap) return null;

    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) return null;
    const rules = readRosterRules(edition?.settings);
    const frozen = statsFrozen(rules) && player.rank != null;
    const rank = frozen ? player.rank : snap.globalRank ?? player.rank;
    const profile = {
      ...asJson(player.profile),
      ...(frozen ? {} : { pp: snap.pp, performance: snap.pp }),
      // Players from before badges were read still get them: only the rank is a snapshot.
      ...(frozen && readBadgeDates(player.profile) ? {} : { badges: snap.badges }),
      coverUrl: snap.coverUrl,
      osuUsername: snap.username,
    };
    const [updated] = await this.db.dbWrite.update(players).set({
      rank,
      country: snap.countryCode ?? player.country,
      profile,
      ...derivePlayerStats(rules, { rank, rating: player.rating, tier: player.tier, profile }),
      updatedAt: new Date(),
    }).where(eq(players.id, playerId)).returning();

    const [user] = await this.db.dbRead.select().from(users).where(eq(users.id, userId)).limit(1);
    if (user) {
      const userProfile = asJson(user.profile);
      const osuIdentity = {
        ...asJson(userProfile.osuIdentity),
        username: snap.username,
        avatarUrl: snap.avatarUrl ?? asJson(userProfile.osuIdentity).avatarUrl ?? null,
        coverUrl: snap.coverUrl,
      };
      await updateUser(this.db.dbWrite, userId, {
        avatarUrl: snap.avatarUrl ?? user.avatarUrl,
        countryCode: snap.countryCode ?? user.countryCode,
        // Merged in the database: the rest of the profile holds sign-in tokens that rotate.
        profile: sql`coalesce(${users.profile}, '{}'::jsonb) || ${JSON.stringify({ osuIdentity })}::jsonb`,
      });
    }
    return updated ?? null;
  }
}
