import { isUniqueViolation, type Database } from '@osutourney/database';
import { processedEvents } from '@osutourney/database/jobs';
import type { ProcessedLedger } from '@osutourney/queue';
import { eq } from 'drizzle-orm';

/** `processed_events` as the ledger the queue consults. */
export function createProcessedLedger(db: Database): ProcessedLedger {
  return {
    async wasProcessed(event_id) {
      const rows = await db
        .select({ event_id: processedEvents.event_id })
        .from(processedEvents)
        .where(eq(processedEvents.event_id, event_id))
        .limit(1);
      return rows.length > 0;
    },
    async markProcessed(input) {
      try {
        await db.insert(processedEvents).values(input);
        return true;
      } catch (error) {
        if (isUniqueViolation(error)) return false;
        throw error;
      }
    },
  };
}
