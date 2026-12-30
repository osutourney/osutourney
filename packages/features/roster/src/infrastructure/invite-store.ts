import type { DbPair } from '@osutourney/database';
import { teamInvites, teams } from '@osutourney/database/roster';
import { and, asc, eq, gt, isNull, or } from 'drizzle-orm';
import type { InviteStore } from '../stores.js';

export function inviteStore(db: DbPair): InviteStore {
  return {
    async invite(id) {
      const [row] = await db.dbRead.select().from(teamInvites).where(eq(teamInvites.id, id)).limit(1);
      return row;
    },
    async between(teamId, userId) {
      const [row] = await db.dbRead.select().from(teamInvites)
        .where(and(eq(teamInvites.team_id, teamId), eq(teamInvites.user_id, userId))).limit(1);
      return row;
    },
    async insert(values) {
      const [created] = await db.dbWrite.insert(teamInvites).values(values).returning();
      return created;
    },
    async update(id, values) {
      const [updated] = await db.dbWrite.update(teamInvites).set(values).where(eq(teamInvites.id, id)).returning();
      return updated;
    },
    pendingFor: (editionId, userId) => db.dbRead.select({
      id: teamInvites.id,
      user_id: teamInvites.user_id,
      invited_by: teamInvites.invited_by,
      team_id: teams.id,
      teamName: teams.name,
      teamLogoUrl: teams.logoUrl,
      captain_id: teams.captain_id,
    }).from(teamInvites)
      .innerJoin(teams, eq(teamInvites.team_id, teams.id))
      .where(and(
        eq(teams.edition_id, editionId),
        eq(teamInvites.status, 'pending'),
        or(isNull(teamInvites.expiresAt), gt(teamInvites.expiresAt, new Date())),
        or(eq(teamInvites.user_id, userId), eq(teams.captain_id, userId)),
      ))
      .orderBy(asc(teamInvites.createdAt)),
    ofTeam: (teamId) => db.dbRead.select().from(teamInvites).where(eq(teamInvites.team_id, teamId))
      .orderBy(asc(teamInvites.createdAt)),
  };
}
