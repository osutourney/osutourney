import type { editions } from '@osutourney/database/edition';
import type { mappools } from '@osutourney/database/mappool';
import type { teamWorkspaces } from '@osutourney/database/product';
import type { teams } from '@osutourney/database/roster';
import type { tournaments } from '@osutourney/database/tournament';
import type { DomainEventInput } from '@osutourney/audit';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';

export type Edition = typeof editions.$inferSelect;
export type Tournament = typeof tournaments.$inferSelect;
export type Mappool = typeof mappools.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type Workspace = typeof teamWorkspaces.$inferSelect;

/** What media asks of the database itself, besides the rows of `MediaSources`. */
export interface MediaStore {
  /** Deletes the images among `urls` that no column of `references` mentions any more. */
  releaseImages(
    storage: Pick<BlobStore, 'publicUrl' | 'delete'>, references: ImageColumns, urls: readonly unknown[],
  ): Promise<void>;
  emitDomainEvent(event: DomainEventInput): Promise<void>;
}

/** The columns a person or the app can write an image URL into; each owner lists its own. */
export type ImageColumns = Array<[PgTable, PgColumn[]]>;

export type BlobStore = {
  put(relativePath: string, body: Buffer, contentType?: string): Promise<void>;
  publicUrl(relativePath: string): string;
  /** A file that is already gone is not an error. */
  delete(relativePath: string): Promise<void>;
  /** The bytes of a stored file, as they arrive. */
  read(relativePath: string): Promise<AsyncIterable<Uint8Array>>;
};

export type AssetKind = 'icon' | 'cover' | 'banner' | 'favicon' | 'background';

export type OptimizedAsset = {
  buffer: Buffer;
  extension: '.webp' | '.ico' | '.gif';
  contentType: string;
};

/** Re-encodes and downscales an upload for the place it goes to. */
export type ImageOptimizer = (kind: AssetKind, input: Buffer, extension: string) => Promise<OptimizedAsset>;
