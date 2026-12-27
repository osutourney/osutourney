import { and, eq, inArray, lt } from 'drizzle-orm';
import type { Database } from './client.js';
import { jobRuns } from './schema/index.js';

const KEEP_SCHEDULED_RUNS_MS = 3 * 24 * 60 * 60_000;

/** Drops old successful runs of jobs that repeat on a timer; failures and requested jobs stay. */
export async function pruneScheduledRuns(db: Database, jobNames: string[], now: Date): Promise<void> {
  await db.delete(jobRuns).where(and(
    inArray(jobRuns.jobName, jobNames),
    eq(jobRuns.status, 'completed'),
    lt(jobRuns.createdAt, new Date(now.getTime() - KEEP_SCHEDULED_RUNS_MS)),
  ));
}
