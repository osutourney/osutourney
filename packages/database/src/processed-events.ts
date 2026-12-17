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

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  return code === '23505';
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
