/**
 * Removes uploaded images that stopped being used. The URL of an image can be copied anywhere
 * in the portal (sheets, pages, libraries, other editions), so a file only goes when no stored
 * text mentions it. History (audit log, domain events) does not count.
 */
import type { Database } from '@osutourney/database';
import { createLogger } from '@osutourney/observability';
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { BlobStore } from '../application/storage.js';

const log = createLogger('media');

/** The columns a person or the app can write an image URL into; each owner lists its own. */
export type ImageColumns = Array<[PgTable, PgColumn[]]>;

/** Only images this app stored; replays and appeal evidence have their own rules. */
const IMAGE_KEY = /(?:edition|tournament|mappool|team|team-workspace)\/(?:icon|cover|banner|background|favicon)\/[0-9a-f-]{36}\.[a-z0-9]+$/;

/** The storage key of an image this store served; `null` for anything else. */
export function ownedImageKey(url: unknown, storage: Pick<BlobStore, 'publicUrl'>): string | null {
  if (typeof url !== 'string') return null;
  const key = IMAGE_KEY.exec(url)?.[0];
  return key && storage.publicUrl(key) === url ? key : null;
}

export async function isImageReferenced(db: Database, references: ImageColumns, key: string): Promise<boolean> {
  // The file name is a UUID: it matches also when the URL was copied with another host.
  const name = key.slice(key.lastIndexOf('/') + 1);
  const exists = (table: PgTable, columns: SQLWrapper[]): SQL => sql`exists (select 1 from ${table} where ${
    sql.join(columns.map((column) => sql`position(${name} in ${column}::text) > 0`), sql` or `)
  })`;
  const checks = references.map(([table, columns]) => exists(table, columns));
  const rows = await db.execute<{ used: boolean }>(sql`select (${sql.join(checks, sql` or `)}) as used`);
  const [row] = Array.isArray(rows) ? rows : (rows as unknown as { rows: Array<{ used: boolean }> }).rows;
  return row?.used !== false;
}

/**
 * Deletes the images among `urls` that nothing mentions any more. Call it after the change that
 * stopped using them is saved. A failure never undoes that change: the file just stays.
 */
export async function releaseImages(
  db: Database,
  storage: Pick<BlobStore, 'publicUrl' | 'delete'>,
  references: ImageColumns,
  urls: readonly unknown[],
): Promise<void> {
  for (const url of new Set(urls)) {
    const key = ownedImageKey(url, storage);
    if (!key) continue;
    try {
      if (!await isImageReferenced(db, references, key)) await storage.delete(key);
    } catch (error) {
      log.warn('image.release_failed', { key, error: error instanceof Error ? error.message : String(error) });
    }
  }
}
