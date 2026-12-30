import type { DomainEventInput } from '@osutourney/audit';
import type { ImageColumns } from './infrastructure/orphans.js';
import type { BlobStore } from './application/storage.js';

/** What media asks of the database itself, besides the rows of `MediaSources`. */
export interface MediaStore {
  /** Deletes the images among `urls` that no column of `references` mentions any more. */
  releaseImages(
    storage: Pick<BlobStore, 'publicUrl' | 'delete'>, references: ImageColumns, urls: readonly unknown[],
  ): Promise<void>;
  emitDomainEvent(event: DomainEventInput): Promise<void>;
}
