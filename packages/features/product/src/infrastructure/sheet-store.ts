import type { DbPair } from '@osutourney/database';
import { teamSheets } from '@osutourney/database/product';
import { asc, and, eq, inArray } from 'drizzle-orm';
import type { TeamSheetStore } from '../stores.js';

export function teamSheetStore(db: DbPair): TeamSheetStore {
  return {
    async sheet(id) {
      const [sheet] = await db.dbRead.select().from(teamSheets).where(eq(teamSheets.id, id)).limit(1);
      return sheet;
    },
    async named(teamId, name) {
      const [sheet] = await db.dbRead.select().from(teamSheets)
        .where(and(eq(teamSheets.team_id, teamId), eq(teamSheets.name, name))).limit(1);
      return sheet;
    },
    async teamOf(id) {
      const [sheet] = await db.dbRead.select({ team_id: teamSheets.team_id }).from(teamSheets)
        .where(eq(teamSheets.id, id)).limit(1);
      return sheet;
    },
    ofTeam: async (teamId) => db.dbRead.select().from(teamSheets).where(eq(teamSheets.team_id, teamId)).orderBy(asc(teamSheets.id)),
    ofTeams: async (teamIds) => db.dbRead.select().from(teamSheets).where(inArray(teamSheets.team_id, teamIds)).orderBy(asc(teamSheets.id)),
    async insert(values) {
      const [created] = await db.dbWrite.insert(teamSheets).values(values).returning();
      return created;
    },
    rewrite: (id, change) => db.dbWrite.transaction(async (tx) => {
      const [before] = await tx.select().from(teamSheets).where(eq(teamSheets.id, id)).for('update').limit(1);
      if (!before) return undefined;
      const [updated] = await tx.update(teamSheets).set(change(before)).where(eq(teamSheets.id, id)).returning();
      return { before, updated };
    }),
  };
}
