import { editions, players, staffMembers, teams, tournaments, users, type Database } from '@osutourney/database';
import { and, eq, inArray } from 'drizzle-orm';

export async function readScreeningPlayer(db: Database, playerId: number) {
  const [row] = await db.select({
    id: players.id,
    status: players.status,
    edition_id: players.edition_id,
    osuId: users.osuId,
  }).from(players)
    .innerJoin(users, eq(players.user_id, users.id))
    .where(eq(players.id, playerId))
    .limit(1);
  return row
    ? { id: row.id, status: row.status, edition_id: row.edition_id, osu_id: row.osuId }
    : undefined;
}

/** Where a user is staff, with the guild each edition is run from. */
export function listStaffGuildRows(db: Database, userId: number) {
  return db.select({
    hostGuildId: staffMembers.hostGuildId,
    active: staffMembers.active,
    edition_id: staffMembers.edition_id,
    guild_id: tournaments.guild_id,
  }).from(staffMembers)
    .innerJoin(editions, eq(editions.id, staffMembers.edition_id))
    .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
    .where(eq(staffMembers.user_id, userId));
}

export async function readTeam(db: Database, teamId: number) {
  const [row] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  return row;
}

export async function listTeamsByIds(db: Database, ids: number[]) {
  if (!ids.length) return [];
  return db.select().from(teams).where(inArray(teams.id, ids));
}

export function listEditionTeamNames(db: Database, editionId: number) {
  return db.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.edition_id, editionId));
}

export async function listTeamMemberUserIds(db: Database, teamId: number): Promise<number[]> {
  const rows = await db.select({ user_id: players.user_id }).from(players).where(eq(players.team_id, teamId));
  return rows.map((row) => row.user_id);
}

/** The players of a team in its edition, with the osu! account each one plays with. */
export function listTeamPlayers(db: Database, teamId: number, editionId: number) {
  return db.select({
    osuId: users.osuId,
    username: users.username,
    userId: users.id,
    playerId: players.id,
    tier: players.tier,
  }).from(players)
    .innerJoin(users, eq(players.user_id, users.id))
    .where(and(eq(players.team_id, teamId), eq(players.edition_id, editionId)));
}

export async function readStaffMember(db: Database, editionId: number, userId: number) {
  const [row] = await db.select({ active: staffMembers.active, roles: staffMembers.roles }).from(staffMembers)
    .where(and(eq(staffMembers.edition_id, editionId), eq(staffMembers.user_id, userId))).limit(1);
  return row;
}
