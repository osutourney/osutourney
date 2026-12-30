import type { Database, DbPair } from '@osutourney/database';
import { players, teams } from '@osutourney/database/roster';
import { and, asc, count, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { TeamStore, TeamTx } from '../stores.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

function teamTx(tx: Tx): TeamTx {
  return {
    async lockTeam(teamId) {
      const [team] = await tx.select({ edition_id: teams.edition_id }).from(teams)
        .where(eq(teams.id, teamId)).limit(1).for('update');
      return team;
    },
    async otherTiers(teamId, playerId) {
      const members = await tx.select({ tier: players.tier }).from(players)
        .where(and(eq(players.team_id, teamId), ne(players.id, playerId)));
      return members.map((member) => member.tier);
    },
    async lockPlayer(playerId) {
      const [player] = await tx.select({ team_id: players.team_id }).from(players)
        .where(eq(players.id, playerId)).limit(1).for('update');
      return player;
    },
    async updatePlayer(id, patch) {
      const [updated] = await tx.update(players).set(patch).where(eq(players.id, id)).returning();
      return updated;
    },
  };
}

export function teamStore(db: DbPair): TeamStore {
  return {
    async team(id) {
      const [team] = await db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
      return team;
    },
    // The listed columns are what the API answers: a new column is not published by accident.
    teamsOfEdition: (editionId) => db.dbRead.select({
      id: teams.id,
      edition_id: teams.edition_id,
      franchise_id: teams.franchise_id,
      captain_id: teams.captain_id,
      division_id: teams.division_id,
      division_assigned_by: teams.division_assigned_by,
      division_assigned_at: teams.division_assigned_at,
      division_assignment_reason: teams.division_assignment_reason,
      division_assignment_source: teams.division_assignment_source,
      name: teams.name,
      logoUrl: teams.logoUrl,
      status: teams.status,
      source: teams.source,
      seed: teams.seed,
      averageRank: teams.averageRank,
      countries: teams.countries,
      editorPlayerIds: teams.editorPlayerIds,
      settings: teams.settings,
      createdAt: teams.createdAt,
      updatedAt: teams.updatedAt,
    }).from(teams)
      .where(eq(teams.edition_id, editionId)).orderBy(asc(teams.createdAt)),
    async insertTeam(values) {
      const [created] = await db.dbWrite.insert(teams).values(values).returning();
      return created;
    },
    async updateTeam(id, values) {
      const [updated] = await db.dbWrite.update(teams).set(values).where(eq(teams.id, id)).returning();
      return updated;
    },
    async deleteTeam(id) {
      await db.dbWrite.delete(teams).where(eq(teams.id, id));
    },
    async teamSize(teamId) {
      const [row] = await db.dbRead.select({ total: count() }).from(players).where(eq(players.team_id, teamId));
      return Number(row?.total ?? 0);
    },
    async player(id) {
      const [player] = await db.dbRead.select().from(players).where(eq(players.id, id)).limit(1);
      return player;
    },
    async playerOf(editionId, userId) {
      const [player] = await db.dbRead.select().from(players)
        .where(and(eq(players.edition_id, editionId), eq(players.user_id, userId))).limit(1);
      return player;
    },
    playerEntries: (editionId, withoutTeam) => db.dbRead.select({
      id: players.id,
      edition_id: players.edition_id,
      user_id: players.user_id,
      team_id: players.team_id,
      division_id: players.division_id,
      division_assigned_by: players.division_assigned_by,
      division_assigned_at: players.division_assigned_at,
      division_assignment_reason: players.division_assignment_reason,
      division_assignment_source: players.division_assignment_source,
      status: players.status,
      rank: players.rank,
      bws: players.bws,
      rating: players.rating,
      tier: players.tier,
      badge: players.badge,
      isReserve: players.isReserve,
      country: players.country,
      timezone: players.timezone,
      profile: players.profile,
      joinedAt: players.joinedAt,
      createdAt: players.createdAt,
      updatedAt: players.updatedAt,
    }).from(players)
      .where(withoutTeam
        ? and(eq(players.edition_id, editionId), isNull(players.team_id))
        : eq(players.edition_id, editionId))
      .orderBy(asc(players.createdAt)),
    playersOfEdition: (editionId) => db.dbRead.select().from(players)
      .where(eq(players.edition_id, editionId)).orderBy(asc(players.id)),
    playersInTeam: (teamId) => db.dbRead.select().from(players).where(eq(players.team_id, teamId)),
    playersInTeams: (teamIds) => db.dbRead.select().from(players).where(inArray(players.team_id, teamIds)),
    freeAccepted: (editionId) => db.dbRead.select().from(players).where(and(
      eq(players.edition_id, editionId),
      eq(players.status, 'accepted'),
      isNull(players.team_id),
    )).orderBy(sql`${players.rank} asc nulls last`, asc(players.createdAt), asc(players.id)),
    async insertPlayer(values) {
      const [created] = await db.dbWrite.insert(players).values(values)
        .onConflictDoNothing({ target: [players.edition_id, players.user_id] }).returning();
      return created;
    },
    async updatePlayer(id, patch) {
      const [updated] = await db.dbWrite.update(players).set(patch).where(eq(players.id, id)).returning();
      return updated;
    },
    async updatePlayers(changes) {
      await db.dbWrite.transaction(async (tx) => {
        for (const { id, patch } of changes) await tx.update(players).set(patch).where(eq(players.id, id));
      });
    },
    transaction: (work) => db.dbWrite.transaction((tx) => work(teamTx(tx))),
    // The second caller is refused, not queued: waiting while the first one needs more
    // connections could exhaust the pool.
    withBalanceLock: (editionId, work) => db.dbWrite.transaction(async (tx) => {
      const [lock] = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtext('team-balance'), ${editionId}::int) as locked`,
      );
      if (!lock?.locked) return { locked: false as const };
      return { locked: true as const, value: await work() };
    }),
  };
}
