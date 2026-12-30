import { byUserId, withAccount, type People } from './people.js';
import type { Database } from '@osutourney/database';
import { players, staffMembers, teams, screenings, teamInvites } from '@osutourney/database/roster';
import { and, eq, inArray, isNotNull, asc, count, isNull, notInArray, sql } from 'drizzle-orm';

export async function readScreeningPlayer(db: Database, playerId: number, people: People) {
  const [row] = await db.select({
    id: players.id, status: players.status, edition_id: players.edition_id, user_id: players.user_id,
  }).from(players).where(eq(players.id, playerId)).limit(1);
  if (!row) return undefined;
  const user = (await byUserId(db, people, [row.user_id])).get(row.user_id);
  return user ? { id: row.id, status: row.status, edition_id: row.edition_id, osu_id: user.osuId } : undefined;
}

/** Where a user is staff, with the guild each edition is run from. */
export async function listStaffGuildRows(
  db: Database, userId: number, guildOfEdition: (db: Database, editionId: number) => Promise<string | null>,
) {
  const rows = await db.select({
    hostGuildId: staffMembers.hostGuildId, active: staffMembers.active, edition_id: staffMembers.edition_id,
  }).from(staffMembers).where(eq(staffMembers.user_id, userId));
  const guilds = new Map<number, string | null>();
  for (const editionId of new Set(rows.map((row) => row.edition_id))) {
    guilds.set(editionId, await guildOfEdition(db, editionId));
  }
  return rows.flatMap((row) => {
    const guild_id = guilds.get(row.edition_id);
    return guild_id == null ? [] : [{ ...row, guild_id }];
  });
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
export async function listTeamPlayers(db: Database, teamId: number, editionId: number, people: People) {
  const rows = await db.select({ playerId: players.id, user_id: players.user_id, tier: players.tier }).from(players)
    .where(and(eq(players.team_id, teamId), eq(players.edition_id, editionId)));
  const listed = await withAccount(db, people, rows, (user) => ({ osuId: user.osuId, username: user.username }));
  return listed.map(({ user_id, ...row }) => ({ ...row, userId: user_id }));
}

export async function readStaffMember(db: Database, editionId: number, userId: number) {
  const [row] = await db.select({ active: staffMembers.active, roles: staffMembers.roles }).from(staffMembers)
    .where(and(eq(staffMembers.edition_id, editionId), eq(staffMembers.user_id, userId))).limit(1);
  return row;
}

export async function listTeamNames(db: Database, teamIds: number[]): Promise<Map<number, string>> {
  if (!teamIds.length) return new Map();
  const rows = await db.select({ id: teams.id, name: teams.name }).from(teams).where(inArray(teams.id, teamIds));
  return new Map(rows.map((row) => [row.id, row.name]));
}

export async function readTeamEdition(db: Database, teamId: number): Promise<number | null> {
  const [row] = await db.select({ editionId: teams.edition_id }).from(teams).where(eq(teams.id, teamId)).limit(1);
  return row?.editionId ?? null;
}

/** Teams each user plays in, across editions. */
export async function listTeamsOfUsers(db: Database, userIds: number[]): Promise<Map<number, number[]>> {
  const result = new Map<number, number[]>();
  if (!userIds.length) return result;
  const rows = await db.select({ userId: players.user_id, teamId: players.team_id }).from(players)
    .where(and(inArray(players.user_id, userIds), isNotNull(players.team_id)));
  for (const row of rows) result.set(row.userId, [...(result.get(row.userId) ?? []), row.teamId!]);
  return result;
}

export async function listEditionParticipants(db: Database, editionId: number) {
  const [teamRows, playerRows, staffRows] = await Promise.all([
    db.select({ id: teams.id }).from(teams).where(eq(teams.edition_id, editionId)),
    db.select({ userId: players.user_id, teamId: players.team_id }).from(players).where(eq(players.edition_id, editionId)),
    db.select({ userId: staffMembers.user_id }).from(staffMembers)
      .where(and(eq(staffMembers.edition_id, editionId), eq(staffMembers.active, true))),
  ]);
  return {
    teamIds: teamRows.map((row) => row.id),
    playerUserIds: playerRows.map((row) => row.userId),
    playingUserIds: playerRows.filter((row) => row.teamId != null).map((row) => row.userId),
    staffUserIds: staffRows.map((row) => row.userId),
  };
}

export async function countByEdition(
  db: Database, kind: 'players' | 'teams', editionIds: number[],
): Promise<Map<number, number>> {
  if (!editionIds.length) return new Map();
  const table = kind === 'players' ? players : teams;
  const rows = await db.select({ editionId: table.edition_id, total: count() }).from(table)
    .where(inArray(table.edition_id, editionIds)).groupBy(table.edition_id);
  return new Map(rows.map((row) => [Number(row.editionId), Number(row.total)]));
}

export function listActiveStaffOfEditions(db: Database, editionIds: number[]) {
  if (!editionIds.length) return Promise.resolve([]);
  return db.select({ edition_id: staffMembers.edition_id, user_id: staffMembers.user_id, roles: staffMembers.roles })
    .from(staffMembers)
    .where(and(inArray(staffMembers.edition_id, editionIds), eq(staffMembers.active, true)));
}

export function listStaffInvolvement(db: Database, userId: number) {
  return db.select({ edition_id: staffMembers.edition_id, roles: staffMembers.roles }).from(staffMembers)
    .where(and(eq(staffMembers.user_id, userId), eq(staffMembers.active, true)));
}

export function listPlayerInvolvement(db: Database, userId: number) {
  return db.select({ edition_id: players.edition_id }).from(players).where(eq(players.user_id, userId));
}

export function listFreeAgentsPublic(db: Database, editionId: number) {
  return db.select().from(players)
    .where(and(eq(players.edition_id, editionId), isNull(players.team_id)))
    .orderBy(asc(players.createdAt));
}

export function listUserTeams(db: Database, userId: number) {
  return db.select({ team: teams }).from(players).innerJoin(teams, eq(teams.id, players.team_id))
    .where(eq(players.user_id, userId)).then((rows) => rows.map((row) => row.team));
}

/** Players and teams as assigning divisions sees them. */
export function listEditionPlayerRows(db: Database, editionId: number, unassignedOnly: boolean) {
  return db.select().from(players)
    .where(and(eq(players.edition_id, editionId), unassignedOnly ? isNull(players.division_id) : undefined));
}

export function listEditionTeamRows(db: Database, editionId: number, unassignedOnly: boolean) {
  return db.select().from(teams)
    .where(and(eq(teams.edition_id, editionId), unassignedOnly ? isNull(teams.division_id) : undefined));
}

export function listPlayersOfTeams(db: Database, editionId: number, teamIds: number[]) {
  if (!teamIds.length) return Promise.resolve([]);
  return db.select().from(players).where(and(eq(players.edition_id, editionId), inArray(players.team_id, teamIds)));
}

export function listEditionScreeningStates(db: Database, editionId: number) {
  return db.select({ player_id: screenings.player_id, status: screenings.status }).from(screenings)
    .where(eq(screenings.edition_id, editionId));
}

export async function isDivisionTeam(db: Database, editionId: number, divisionId: number, teamId: number) {
  const [row] = await db.select({ id: teams.id }).from(teams).where(and(
    eq(teams.id, teamId), eq(teams.edition_id, editionId), eq(teams.division_id, divisionId),
  )).limit(1);
  return row != null;
}

export async function countInDivision(db: Database, divisionId: number, type: 'player' | 'team'): Promise<number> {
  const table = type === 'player' ? players : teams;
  const [row] = await db.select({ total: count() }).from(table).where(eq(table.division_id, divisionId));
  return Number(row?.total ?? 0);
}

/** Players still signed up: everyone but those rejected or out. */
export async function listEditionEntrants(db: Database, editionId: number) {
  return db.select({
    team_id: players.team_id, rank: players.rank, bws: players.bws, tier: players.tier,
    country: players.country, profile: players.profile,
    division_id: sql<number | null>`coalesce(${players.division_id}, ${teams.division_id})`.mapWith(Number),
  }).from(players)
    .leftJoin(teams, eq(players.team_id, teams.id))
    .where(and(eq(players.edition_id, editionId), notInArray(players.status, ['rejected', 'withdrawn'])));
}

export async function listDivisionTeams(db: Database, divisionId: number) {
  return db.select({ averageRank: teams.averageRank, countries: teams.countries, settings: teams.settings })
    .from(teams).where(eq(teams.division_id, divisionId));
}

export async function countPendingAppeals(db: Database, editionId: number): Promise<number> {
  const [row] = await db.select({ total: count() }).from(screenings)
    .where(and(eq(screenings.edition_id, editionId), eq(screenings.appealStatus, 'pending')));
  return row?.total ?? 0;
}

export async function readPlayer(db: Database, playerId: number) {
  const [row] = await db.select().from(players).where(eq(players.id, playerId)).limit(1);
  return row;
}

/** Where an image URL can be written. */
export const rosterImageColumns = [
  [teams, [teams.logoUrl, teams.settings]],
] satisfies Array<[unknown, unknown[]]>;

export async function isTeamPlayer(db: Database, teamId: number, userId: number): Promise<boolean> {
  const [row] = await db.select({ id: players.id }).from(players)
    .where(and(eq(players.team_id, teamId), eq(players.user_id, userId))).limit(1);
  return row !== undefined;
}

export function listEditionPlayersById(db: Database, editionId: number) {
  return db.select().from(players).where(eq(players.edition_id, editionId)).orderBy(asc(players.id));
}

/** The team, held until the transaction ends. */
export async function lockTeam(db: Database, teamId: number) {
  const [row] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1).for('update');
  return row;
}

export async function lockPlayer(db: Database, playerId: number) {
  const [row] = await db.select().from(players).where(eq(players.id, playerId)).limit(1).for('update');
  return row;
}

export async function readEditionPlayer(db: Database, editionId: number, userId: number) {
  const [row] = await db.select().from(players)
    .where(and(eq(players.edition_id, editionId), eq(players.user_id, userId))).limit(1);
  return row;
}

export function listPlayersOfTeamById(db: Database, teamId: number) {
  return db.select().from(players).where(eq(players.team_id, teamId)).orderBy(asc(players.id));
}

export function listCaptainedTeams(db: Database, editionId: number, userId: number) {
  return db.select().from(teams).where(and(eq(teams.edition_id, editionId), eq(teams.captain_id, userId)));
}

export async function readTeamInvite(db: Database, teamId: number, userId: number) {
  const [row] = await db.select().from(teamInvites)
    .where(and(eq(teamInvites.team_id, teamId), eq(teamInvites.user_id, userId))).limit(1);
  return row;
}

export function listTeamInvites(db: Database, teamId: number) {
  return db.select().from(teamInvites).where(eq(teamInvites.team_id, teamId))
    .orderBy(asc(teamInvites.createdAt), asc(teamInvites.id));
}

/** Seeded teams first, in seed order. */
export function listEditionTeamsBySeed(db: Database, editionId: number) {
  return db.select().from(teams).where(eq(teams.edition_id, editionId)).orderBy(asc(teams.seed));
}
