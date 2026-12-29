/**
 * The mappack of a pool: one zip with the `.osz` of every map, for players to import at once.
 * osu! only serves downloads to signed-in people, so the sets come from a public mirror.
 */
import { randomUUID } from 'node:crypto';
import { zipSync, type Zippable } from 'fflate';

/** A pool of marathons stays below this; more would not fit in the worker. */
const MAX_PACK_BYTES = 600 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 180_000;

export type PackSources = {
  describe(osuBeatmapId: number): Promise<{ beatmapSetId?: number | null; artist?: string; title?: string }>;
  download(beatmapSetId: number): Promise<Uint8Array>;
};

export type PackStore = {
  put(relativePath: string, body: Buffer, contentType?: string): Promise<void>;
  publicUrl(relativePath: string): string;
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

/** Builds and stores the pack; a pack with a map missing is never published. */
export async function buildMappack(osuBeatmapIds: number[], sources: PackSources, store: PackStore) {
  if (!osuBeatmapIds.length) throw new Error('The pool has no maps yet');
  const files: Zippable = {};
  const sets = new Set<number>();
  let size = 0;
  for (const id of osuBeatmapIds) {
    const map = await sources.describe(id);
    if (!map.beatmapSetId) throw new Error(`osu! names no set for map ${id}`);
    if (sets.has(map.beatmapSetId)) continue;
    sets.add(map.beatmapSetId);
    const bytes = await sources.download(map.beatmapSetId);
    size += bytes.length;
    if (size > MAX_PACK_BYTES) throw new Error('The maps are too large for one pack');
    // `.osz` files are zips already: stored, not compressed again.
    files[fileName(map.beatmapSetId, map.artist, map.title)] = [bytes, { level: 0 }];
  }
  const key = `mappool/pack/${randomUUID()}.zip`;
  await store.put(key, Buffer.from(zipSync(files)), 'application/zip');
  return { url: store.publicUrl(key), sets: sets.size };
}

function fileName(setId: number, artist?: string, title?: string) {
  const name = [artist, title].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').slice(0, 120);
  return `${setId}${name ? ` ${name}` : ''}.osz`;
}
