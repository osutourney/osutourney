import type { DbPair } from '@osutourney/database';
import type { OperationsStore } from '../stores.js';
import { memberStore } from './member-store.js';
import { reportStore } from './report-store.js';
import { requestStore } from './request-store.js';

/** The operations tables, and the platform-wide reads, over a database. */
export function createOperationsStore(db: DbPair): OperationsStore {
  return { members: memberStore(db), requests: requestStore(db), reports: reportStore(db) };
}
