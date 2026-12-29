/**
 * The mappack of a pool. Each beatmapset is stored once and shared by every pack that holds it; the
 * zip a player downloads is put together on the way out, so nothing is stored twice.
 * osu! only serves downloads to signed-in people, so the sets come from a public mirror.
 */
import { createHash, randomUUID } from 'node:crypto';
import { beatmaps, mappackFiles, mappools, mappoolPackFiles, type Database } from '@osutourney/database';
import { and, eq, sql } from 'drizzle-orm';
import { Zip, ZipPassThrough } from 'fflate';
import { patchMappoolRules } from './infrastructure/writes.js';

/** A pool of marathons stays below this; fflate writes no ZIP64. */
const MAX_PACK_BYTES = 600 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 180_000;

export type PackDb = { dbRead: Database; dbWrite: Database };

export type PackSources = {
  describe(osuBeatmapId: number): Promise<{
    beatmapSetId?: number | null; setUpdatedAt?: string; artist?: string; title?: string;
  }>;
  download(beatmapSetId: number): Promise<Uint8Array>;
};

export type PackStore = {
  put(relativePath: string, body: Buffer, contentType?: string): Promise<void>;
  delete(relativePath: string): Promise<void>;
};

/** Downloads one set from the mirror; anything that is not a zip is an error page, not a map. */
export function mirrorDownload(mirrorUrl: string): PackSources['download'] {
  return async (beatmapSetId) => {
    const response = await fetch(`${mirrorUrl.replace(/\/$/, '')}/${beatmapSetId}`, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The mirror answered ${response.status} for set ${beatmapSetId}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error(`The mirror sent no map for set ${beatmapSetId}`);
    return bytes;
  };
}

/** Gathers the sets of the pool; a pack with a map missing is never published. */
export async function buildMappack(db: PackDb, mappool_id: number, sources: PackSources, store: PackStore) {
  const rows = await db.dbRead.select({ osuBeatmapId: beatmaps.osuBeatmapId })
    .from(beatmaps).where(eq(beatmaps.mappool_id, mappool_id));
  if (!rows.length) throw new Error('The pool has no maps yet');
  const ids = rows.map((row) => row.osuBeatmapId);
  const files = new Map<number, number>();
  let size = 0;
  let downloaded = 0;
  for (const id of ids) {
    const map = await sources.describe(id);
    const setId = map.beatmapSetId;
    if (!setId) throw new Error(`osu! names no set for map ${id}`);
    if (files.has(setId)) continue;
    const version = map.setUpdatedAt ?? '';
    let file = await claim(db.dbWrite, setId, version);
    if (!file) {
      downloaded += 1;
      file = await keep(db.dbWrite, store, {
        beatmapsetId: setId, version, fileName: fileName(setId, map.artist, map.title),
      }, await sources.download(setId));
    }
    size += file.size;
    if (size > MAX_PACK_BYTES) throw new Error('The maps are too large for one pack');
    files.set(setId, file.id);
  }
  await db.dbWrite.transaction(async (tx) => {
    await tx.delete(mappoolPackFiles).where(eq(mappoolPackFiles.mappool_id, mappool_id));
    await tx.insert(mappoolPackFiles).values([...files.values()].map((file_id) => ({ mappool_id, file_id })));
  });
  await patchMappoolRules(db.dbWrite, mappool_id, {
    mappackStatus: 'ready', mappackError: null, mappackMaps: mappackSignature(ids),
  });
  return { sets: files.size, downloaded };
}

/** What a pack was built from: a pool that no longer matches it has an outdated pack. */
export function mappackSignature(osuBeatmapIds: number[]): string {
  return [...new Set(osuBeatmapIds)].sort((a, b) => a - b).join(',');
}

/** Takes the stored copy of a set, marking it in use so the sweep leaves it alone. */
async function claim(db: Database, setId: number, version: string) {
  const [file] = await db.update(mappackFiles).set({ usedAt: new Date() })
    .where(and(eq(mappackFiles.beatmapsetId, setId), eq(mappackFiles.version, version))).returning();
  return file;
}

async function keep(
  db: Database,
  store: PackStore,
  set: { beatmapsetId: number; version: string; fileName: string },
  bytes: Uint8Array,
) {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  // osu! may date a set anew without its download changing.
  const [same] = await db.update(mappackFiles).set({ version: set.version, usedAt: new Date() })
    .where(and(eq(mappackFiles.beatmapsetId, set.beatmapsetId), eq(mappackFiles.sha256, sha256))).returning();
  if (same) return same;
  const path = `mappack/sets/${randomUUID()}.osz`;
  await store.put(path, Buffer.from(bytes), 'application/octet-stream');
  const [saved] = await db.insert(mappackFiles).values({ ...set, sha256, path, size: bytes.length })
    .onConflictDoNothing().returning();
  if (saved) return saved;
  // Another build stored this set first: theirs stays.
  await store.delete(path);
  const winner = await claim(db, set.beatmapsetId, set.version);
  if (!winner) throw new Error(`Set ${set.beatmapsetId} could not be stored`);
  return winner;
}

export function listPackFiles(db: Database, mappool_id: number) {
  return db.select({ path: mappackFiles.path, fileName: mappackFiles.fileName })
    .from(mappoolPackFiles)
    .innerJoin(mappackFiles, eq(mappackFiles.id, mappoolPackFiles.file_id))
    .where(eq(mappoolPackFiles.mappool_id, mappool_id))
    .orderBy(sql`${mappackFiles.fileName}`);
}

export async function readPackPool(db: Database, mappool_id: number) {
  const [pool] = await db.select({
    name: mappools.name, edition_id: mappools.edition_id, published: mappools.published,
  }).from(mappools).where(eq(mappools.id, mappool_id)).limit(1);
  return pool;
}

/** The pack as one zip, stored without compression (`.osz` files are zips already). */
export async function* zipPack(
  files: Array<{ path: string; fileName: string }>,
  read: (path: string) => Promise<AsyncIterable<Uint8Array>>,
): AsyncGenerator<Uint8Array> {
  const out: Uint8Array[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    out.push(chunk);
  });
  for (const file of files) {
    const body = await read(file.path);
    const entry = new ZipPassThrough(file.fileName);
    zip.add(entry);
    for await (const chunk of body) {
      entry.push(chunk);
      yield* out.splice(0);
    }
    entry.push(new Uint8Array(0), true);
    yield* out.splice(0);
  }
  zip.end();
  yield* out.splice(0);
}

function fileName(setId: number, artist?: string, title?: string) {
  const name = [artist, title].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').slice(0, 120);
  return `${setId}${name ? ` ${name}` : ''}.osz`;
}
