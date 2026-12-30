import type { DbPair } from '@osutourney/database';
import { mappoolSuggestions } from '@osutourney/database/mappool';
import { and, desc, eq } from 'drizzle-orm';
import type { SuggestionStore } from '../stores.js';

export function suggestionStore(db: DbPair): SuggestionStore {
  const oneOf = (mappoolId: number, id: number) =>
    and(eq(mappoolSuggestions.id, id), eq(mappoolSuggestions.mappool_id, mappoolId));
  return {
    ofPool: (mappoolId) => db.dbRead.select().from(mappoolSuggestions)
      .where(eq(mappoolSuggestions.mappool_id, mappoolId))
      .orderBy(desc(mappoolSuggestions.createdAt), desc(mappoolSuggestions.id)),
    async poolOf(id) {
      const [row] = await db.dbRead.select({ mappool_id: mappoolSuggestions.mappool_id })
        .from(mappoolSuggestions).where(eq(mappoolSuggestions.id, id)).limit(1);
      return row?.mappool_id ?? null;
    },
    async find(mappoolId, id) {
      const [row] = await db.dbWrite.select().from(mappoolSuggestions).where(oneOf(mappoolId, id)).limit(1);
      return row;
    },
    async insert(values) {
      const [row] = await db.dbWrite.insert(mappoolSuggestions).values(values).returning();
      return row;
    },
    async delete(mappoolId, id) {
      const [row] = await db.dbWrite.delete(mappoolSuggestions).where(oneOf(mappoolId, id)).returning();
      return row;
    },
  };
}
