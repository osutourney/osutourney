import { eq } from 'drizzle-orm';
import type { Database } from './client.js';
import { processedEvents } from './schema.js';

export async function wasEventProcessed(
  db: Database,
  event_id: string,
): Promise<boolean> {
  const rows = await db
    .select({ event_id: processedEvents.event_id })
    .from(processedEvents)
    .where(eq(processedEvents.event_id, event_id))
    .limit(1);

  return rows.length > 0;
}

/** Postgres 23505, thrown by the driver or wrapped by Drizzle as the `cause`. */
export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, cause } = error as { code?: unknown; cause?: unknown };
  return String(code ?? '') === '23505' || isUniqueViolation(cause);
}

export async function markEventProcessed(
  db: Database,
  input: { event_id: string; jobName: string; region?: string },
): Promise<boolean> {
  try {
    await db.insert(processedEvents).values({
      event_id: input.event_id,
      jobName: input.jobName,
      region: input.region,
    });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}
