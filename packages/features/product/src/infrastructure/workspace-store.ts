import type { DbPair } from '@osutourney/database';
import { teamWorkspaces } from '@osutourney/database/product';
import { asc, eq, sql } from 'drizzle-orm';
import type { TeamWorkspaceStore } from '../stores.js';

export function teamWorkspaceStore(db: DbPair): TeamWorkspaceStore {
  const ofTeam = async (teamId: number) => {
    const [workspace] = await db.dbRead.select().from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, teamId)).limit(1);
    return workspace;
  };
  return {
    async workspace(id) {
      const [workspace] = await db.dbRead.select().from(teamWorkspaces).where(eq(teamWorkspaces.id, id)).limit(1);
      return workspace;
    },
    ofTeam,
    async settingsOfTeam(teamId) {
      const [workspace] = await db.dbRead.select({ settings: teamWorkspaces.settings }).from(teamWorkspaces)
        .where(eq(teamWorkspaces.team_id, teamId)).limit(1);
      return workspace;
    },
    async teamOf(id) {
      const [workspace] = await db.dbRead.select({ team_id: teamWorkspaces.team_id }).from(teamWorkspaces)
        .where(eq(teamWorkspaces.id, id)).limit(1);
      return workspace;
    },
    async byJoinToken(token) {
      const [workspace] = await db.dbRead.select().from(teamWorkspaces)
        .where(sql`${teamWorkspaces.settings}->'joinLink'->>'token' = ${token}`)
        .limit(1);
      return workspace;
    },
    all: async () => db.dbRead.select().from(teamWorkspaces).orderBy(asc(teamWorkspaces.updatedAt), asc(teamWorkspaces.id)),
    async insert(values) {
      const [created] = await db.dbWrite.insert(teamWorkspaces).values(values).returning();
      return created;
    },
    rewrite: (id, change) => db.dbWrite.transaction(async (tx) => {
      const [before] = await tx.select().from(teamWorkspaces).where(eq(teamWorkspaces.id, id)).for('update').limit(1);
      if (!before) return undefined;
      const [updated] = await tx.update(teamWorkspaces).set(change(before))
        .where(eq(teamWorkspaces.id, id)).returning();
      return { before, updated };
    }),
  };
}
