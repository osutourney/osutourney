import { players, staffMembers, users, type Database } from '@osutourney/database';
import { and, asc, eq } from 'drizzle-orm';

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