import { recordOutboxEvent } from '@osutourney/audit';
import type { Database } from '@osutourney/database';

/** A pool went public; the worker announces it once. */
export const recordMappoolReleased = (db: Database, mappoolId: number) => recordOutboxEvent(db, {
  aggregateType: 'mappool', aggregateId: String(mappoolId), type: 'mappool.released', payload: { mappoolId },
});
