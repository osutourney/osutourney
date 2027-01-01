import type { DbPair } from '@osutourney/database';
import type { CommunityStore } from '../stores.js';
import { followStore } from './follow-store.js';
import { shiftStore } from './shift-store.js';
import { eventStore } from './event-store.js';
import { surveyStore } from './survey-store.js';
import { threadStore } from './thread-store.js';

/** The community tables over a database. */
export function createCommunityStore(db: DbPair): CommunityStore {
  return {
    threads: threadStore(db), surveys: surveyStore(db), follows: followStore(db), shifts: shiftStore(db),
    events: eventStore(db),
  };
}
