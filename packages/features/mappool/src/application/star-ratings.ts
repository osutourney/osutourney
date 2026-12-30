import type { MappoolDirectory } from './directory.js';
import type { AuditRecorder } from '@osutourney/audit';
import { modsFromSlot } from '@osutourney/contracts';
import { normalizeModsFromUnknown } from '@osutourney/contracts/mod-score';
import type { OsuBeatmapClient } from './osu-beatmap-fetcher.js';
import type { MappoolStore } from '../stores.js';

/** Mods the map is rated with: those of its slot, or the ones picked in SP/HP slots. */
export function ratingMods(slot: string | null | undefined, mods: unknown): string[] {
  return normalizeModsFromUnknown(modsFromSlot(slot, normalizeModsFromUnknown(mods)));
}

const BATCH_SIZE = 70;
/** Up to three requests per map: stays within the 60 per minute osu! asks for. */
const PAUSE_MS = 3_000;
/** A map that failed (deleted, osu! down) waits this long for its next try. */
const RETRY_AFTER_MS = 60 * 60_000;

/** Fills the ratings still unknown (`star_rating_mods` null), oldest first. */
export async function refreshPendingStarRatings(
  store: Pick<MappoolStore, 'ratings'>,
  osu: Pick<OsuBeatmapClient, 'resolveBeatmap'>,
  audit: AuditRecorder,
  directory: Pick<MappoolDirectory, 'editionGamemodes'>,
  options: { pause?: (ms: number) => Promise<void>; now?: Date } = {},
): Promise<{ pending: number; refreshed: number; failed: number }> {
  const pause = options.pause ?? ((ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); }));
  const now = options.now ?? new Date();
  const rows = await store.ratings.unrated(new Date(now.getTime() - RETRY_AFTER_MS), BATCH_SIZE);

  const gamemodes = await directory.editionGamemodes([...new Set(rows.map((row) => row.edition_id))]);

  let refreshed = 0;
  for (const [index, row] of rows.entries()) {
    if (index > 0) await pause(PAUSE_MS);
    const mods = ratingMods(row.slot, row.mods);
    let stars: { starRating?: number; starRatingMods?: number } = {};
    let mode: string | undefined;
    try {
      const snap = await osu.resolveBeatmap(row.osuBeatmapId, mods, gamemodes.get(row.edition_id) ?? 'osu');
      mode = snap.mode;
      stars = { starRating: snap.starRating, starRatingMods: snap.starRatingMods };
    } catch (error) {
      console.warn(JSON.stringify({
        service: 'mappool',
        level: 'warn',
        message: 'star rating refresh failed',
        beatmapId: row.osuBeatmapId,
        error: error instanceof Error ? error.message : String(error),
      }));
    }
    // Skips a map edited meanwhile: its own save already asked for the new rating.
    const saved = await store.ratings.save(row, stars, mode);
    if (!saved || stars.starRatingMods == null) continue;
    refreshed += 1;
    await audit({
      action: 'beatmap.star_rating_refresh', entityType: 'beatmap', entityId: String(row.id), after: { ...stars, mods },
    });
  }
  return { pending: rows.length, refreshed, failed: rows.length - refreshed };
}
