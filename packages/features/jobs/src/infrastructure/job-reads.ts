import type { Database } from '@osutourney/database';
import { jobRuns } from '@osutourney/database/jobs';
import { and, desc, eq, or, sql } from 'drizzle-orm';

export function findJobRun(dbRead: Database, id: number) {
  return dbRead.select().from(jobRuns).where(eq(jobRuns.id, id)).limit(1);
}

export async function listJobRuns(
  dbRead: Database,
  opts?: { jobName?: string; status?: string; limit?: number; page?: number; q?: string },
) {
  const jobName = typeof opts === 'string' ? opts : opts?.jobName;
  const status = typeof opts === 'object' ? opts?.status : undefined;
  const limit = typeof opts === 'object' && opts?.limit ? opts.limit : 100;
  const page = typeof opts === 'object' ? opts?.page : undefined;
  const needle = typeof opts === 'object' ? opts?.q?.trim() : '';

  const filters = [];
  if (jobName) filters.push(eq(jobRuns.jobName, jobName));
  if (status) filters.push(eq(jobRuns.status, status));
  if (needle) {
    const pattern = `%${needle}%`;
    filters.push(or(
      sql`${jobRuns.jobName} ilike ${pattern}`,
      sql`${jobRuns.jobId} ilike ${pattern}`,
      sql`${jobRuns.error} ilike ${pattern}`,
    ));
  }

  const where = filters.length === 0 ? undefined : filters.length === 1 ? filters[0] : and(...filters);
  const offset = page ? (Math.max(page, 1) - 1) * limit : 0;
  const list = dbRead.select().from(jobRuns);
  const items = where
    ? await list.where(where).orderBy(desc(jobRuns.createdAt)).limit(limit).offset(offset)
    : await list.orderBy(desc(jobRuns.createdAt)).limit(limit).offset(offset);
  if (!page) return items;
  const countQuery = dbRead.select({ value: sql<number>`count(*)` }).from(jobRuns);
  const [totalRow] = where ? await countQuery.where(where) : await countQuery;
  const total = Number(totalRow?.value ?? 0);
  return {
    items,
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit) || 1) },
  };
}
