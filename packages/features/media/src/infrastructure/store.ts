import { emitDomainEvent } from '@osutourney/audit';
import type { DbPair } from '@osutourney/database';
import type { MediaStore } from '../stores.js';
import { releaseImages } from './orphans.js';

export function createMediaStore({ dbWrite }: DbPair): MediaStore {
  return {
    releaseImages: (storage, references, urls) => releaseImages(dbWrite, storage, references, urls),
    emitDomainEvent: (event) => emitDomainEvent(dbWrite, event),
  };
}
