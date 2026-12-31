import { withAccount, type People } from './people.js';
import type { Database } from '@osutourney/database';
import { players, staffMembers, teamDrafts } from '@osutourney/database/roster';
import { and, asc, eq, ne } from 'drizzle-orm';

/** Whether the public site has a captain draft to show. */
export async function hasPublicDraft(db: Database, editionId: number): Promise<boolean> {
  const rows = await db.select({ id: teamDrafts.id }).from(teamDrafts)
    .where(and(eq(teamDrafts.edition_id, editionId), ne(teamDrafts.status, 'setup'))).limit(1);
  return rows.length > 0;
}

export async function listSitePlayers(db: Database, editionId: number, people: People) {
  const rows = await db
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
    })
    .from(players)
    .where(eq(players.edition_id, editionId))
    .orderBy(asc(players.createdAt));
  return withAccount(db, people, rows, (user) => ({
    username: user.username, osuId: user.osuId, avatarUrl: user.avatarUrl, countryCode: user.countryCode,
  }));
}

/** Staff of an edition plus the given users, with what Bancho and Discord call them. */
export async function listLobbyRefereeContacts(db: Database, editionId: number, userIds: number[], people: People) {
  const contact = (user: Awaited<ReturnType<People>>[number]) => ({
    userId: user.id, osuId: user.osuId, username: user.username, discordId: user.discordId,
  });
  const [assigned, staffRows] = await Promise.all([
    userIds.length ? people(db, userIds) : [],
    db.select({ user_id: staffMembers.user_id, roles: staffMembers.roles }).from(staffMembers)
      .where(and(eq(staffMembers.edition_id, editionId), eq(staffMembers.active, true))),
  ]);
  const staff = await withAccount(db, people, staffRows, contact);
  return { assigned: assigned.map(contact), staff: staff.map(({ user_id: _userId, ...row }) => row) };
}

export async function listSiteStaff(db: Database, editionId: number, people: People) {
  const rows = await db
    .select({
      id: staffMembers.id,
      edition_id: staffMembers.edition_id,
      user_id: staffMembers.user_id,
      roles: staffMembers.roles,
      active: staffMembers.active,
    })
    .from(staffMembers)
    .where(and(eq(staffMembers.edition_id, editionId), eq(staffMembers.active, true)))
    .orderBy(asc(staffMembers.createdAt));
  return withAccount(db, people, rows, (user) => ({
    username: user.username, avatarUrl: user.avatarUrl, countryCode: user.countryCode,
    osuId: user.osuId, discordUsername: discordName(user),
  }));
}

/** What Discord calls the account: how players reach a staff member. */
function discordName(user: { discordId: string | null; username: string; profile: unknown }): string | null {
  const identity = (user.profile as { discordIdentity?: { username?: unknown } } | null)?.discordIdentity;
  const name = typeof identity?.username === 'string' ? identity.username.trim() : '';
  return name || (user.discordId ? user.username : null);
}
