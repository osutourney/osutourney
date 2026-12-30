import type { Database } from '@osutourney/database';
import { jobRuns } from '@osutourney/database/jobs';
import { and, eq, inArray, lt } from 'drizzle-orm';

/** The only writer of `job_runs`. Accepts a transaction as well as the database. */
type Writer = Pick<Database, 'insert' | 'update'>;

export function createJobRun(db: Writer, run: typeof jobRuns.$inferInsert) {
  return db.insert(jobRuns).values(run).returning();
}

export function updateJobRun(db: Writer, id: number, patch: Partial<typeof jobRuns.$inferInsert>) {
  return db.update(jobRuns).set({ updatedAt: new Date(), ...patch }).where(eq(jobRuns.id, id));
}

const KEEP_SCHEDULED_RUNS_MS = 3 * 24 * 60 * 60_000;

/** Drops old successful runs of jobs that repeat on a timer; failures and requested jobs stay. */
export async function pruneScheduledRuns(db: Database, jobNames: string[], now: Date): Promise<void> {
  await db.delete(jobRuns).where(and(
    inArray(jobRuns.jobName, jobNames),
    eq(jobRuns.status, 'completed'),
    lt(jobRuns.createdAt, new Date(now.getTime() - KEEP_SCHEDULED_RUNS_MS)),
  ));
}
