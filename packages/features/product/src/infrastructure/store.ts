import { emitDomainEvent } from '@osutourney/audit';
import type { DbPair } from '@osutourney/database';
import type { ProductStore } from '../stores.js';
import { availabilityStore } from './availability-store.js';
import { scheduleStore } from './schedule-store.js';
import { teamSheetStore } from './sheet-store.js';
import { teamWorkspaceStore } from './workspace-store.js';

/** The product tables over a database. */
export function createProductStore(db: DbPair): ProductStore {
  return {
    replica: db.dbRead,
    primary: db.dbWrite,
    sheets: teamSheetStore(db),
    workspaces: teamWorkspaceStore(db),
    availability: availabilityStore(db),
    schedule: scheduleStore(db),
    transaction: (work) => db.dbWrite.transaction((tx) => {
      const bound = tx as unknown as DbPair['dbWrite'];
      return work(tx, createProductStore({ dbRead: bound, dbWrite: bound }));
    }),
    emit: (event) => emitDomainEvent(db.dbWrite, event),
  };
}
