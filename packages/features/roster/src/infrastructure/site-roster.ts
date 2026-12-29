import { players, staffMembers, teamDrafts, users, type Database } from '@osutourney/database';
import { and, asc, eq, ne, inArray } from 'drizzle-orm';

/** Whether the public site has a captain draft to show. */
export async function hasPublicDraft(db: Database, editionId: number): Promise<boolean> {
  const rows = await db.select({ id: teamDrafts.id }).from(teamDrafts)
    .where(and(eq(teamDrafts.edition_id, editionId), ne(teamDrafts.status, 'setup'))).limit(1);
  return rows.length > 0;
}

export function listSitePlayers(db: Database, editionId: number) {
  return db
    .select({
      id: players.id,
      edition_id: players.edition_id,
      user_id: players.user_id,
      team_id: players.team_id,
      division_id: players.division_id,
      status: players.status,
      rank: players.rank,
      bws: players.bws,
      rating: players.rating,
      tier: players.tier,
      badge: players.badge,
      isReserve: players.isReserve,
      country: players.country,
      username: users.username,
      osuId: users.osuId,
      avatarUrl: users.avatarUrl,
      countryCode: users.countryCode,
    })
    .from(players)
    .innerJoin(users, eq(players.user_id, users.id))
    .where(eq(players.edition_id, editionId))
    .orderBy(asc(players.createdAt));
}

/** Staff of an edition plus the given users, with what Bancho and Discord call them. */
export async function listLobbyRefereeContacts(db: Database, editionId: number, userIds: number[]) {
  const columns = { userId: users.id, osuId: users.osuId, username: users.username, discordId: users.discordId };
  const [assigned, staff] = await Promise.all([
    userIds.length ? db.select(columns).from(users).where(inArray(users.id, userIds)) : [],
    db.select({ ...columns, roles: staffMembers.roles })
      .from(staffMembers)
      .innerJoin(users, eq(staffMembers.user_id, users.id))
      .where(and(eq(staffMembers.edition_id, editionId), eq(staffMembers.active, true))),
  ]);
  return { assigned, staff };
}

export function listSiteStaff(db: Database, editionId: number) {
  return db
    .select({
      id: staffMembers.id,
      edition_id: staffMembers.edition_id,
      user_id: staffMembers.user_id,
      roles: staffMembers.roles,
      active: staffMembers.active,
      username: users.username,
      avatarUrl: users.avatarUrl,
      countryCode: users.countryCode,
    })
    .from(staffMembers)
    .innerJoin(users, eq(staffMembers.user_id, users.id))
    .where(and(eq(staffMembers.edition_id, editionId), eq(staffMembers.active, true)))
    .orderBy(asc(staffMembers.createdAt));
}