import type { DbPair } from '@osutourney/database';
import type { MappoolStore } from '../stores.js';
import { packStore } from './pack-store.js';
import { jobStore, poolStore, type PlayHistory } from './pool-store.js';
import { ratingStore } from './rating-store.js';
import { replayStore } from './replay-store.js';
import { suggestionStore } from './suggestion-store.js';

/** The mappool tables over a database; `wasPlayed` is competition's answer about a map. */
export function createMappoolStore(db: DbPair, wasPlayed: PlayHistory): MappoolStore {
  return {
    pools: poolStore(db, wasPlayed),
    suggestions: suggestionStore(db),
    replays: replayStore(db),
    ratings: ratingStore(db),
    packs: packStore(db),
    jobs: jobStore(db),
  };
}
