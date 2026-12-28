import { jobRuns, type Database } from '@osutourney/database';
import { eq } from 'drizzle-orm';

/** The only writer of `job_runs`. Accepts a transaction as well as the database. */
type Writer = Pick<Database, 'insert' | 'update'>;

export function createJobRun(db: Writer, run: typeof jobRuns.$inferInsert) {
  return db.insert(jobRuns).values(run).returning();
}

export function updateJobRun(db: Writer, id: number, patch: Partial<typeof jobRuns.$inferInsert>) {
  return db.update(jobRuns).set({ updatedAt: new Date(), ...patch }).where(eq(jobRuns.id, id));
}
