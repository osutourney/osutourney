import type { Database } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { eq, sql } from 'drizzle-orm';
import type { EditionSettingsPatch } from '@osutourney/contracts/stored-edition-settings';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function insertEdition(db: Pick<Database, 'insert'>, edition: typeof editions.$inferInsert) {
  return db.insert(editions).values(edition);
}

export function updateEditionRow(db: Pick<Database, 'update'>, id: number, values: Partial<typeof editions.$inferInsert>) {
  return db.update(editions).set({ updatedAt: new Date(), ...values }).where(eq(editions.id, id));
}

export function mergeEditionSettings(db: Pick<Database, 'update'>, id: number, values: EditionSettingsPatch) {
  return db.update(editions).set({
    // Only these keys, so settings saved meanwhile stay.
    settings: sql`coalesce(${editions.settings}, '{}'::jsonb) || ${JSON.stringify(values)}::jsonb`,
    updatedAt: new Date(),
  }).where(eq(editions.id, id));
}

export function transitionEditionStatus(db: Pick<Database, 'update'>, id: number, status: string, values: Partial<typeof editions.$inferInsert> = {}) {
  return db.update(editions).set({ status, ...values, version: sql`${editions.version} + 1`, updatedAt: new Date() }).where(eq(editions.id, id));
}
