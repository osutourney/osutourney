import { randomUUID } from 'node:crypto';
import { MappoolReplays, type ReplayStore } from './replays.js';
import { MappoolSuggestions } from './suggestions.js';
import type { SlotTakeoverDto } from '@osutourney/contracts/features';
import { removeFromPool, takeSlot, withPoolLock, type PlayHistory } from './curation.js';
import type { AuditRecorder } from '@osutourney/audit';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { canPlayBeatmap } from '@osutourney/contracts/beatmap-stats';
import {
  type CreateBeatmapDto,
  type CreateMappoolDto,
  type MappoolPackJob,
  type UpdateBeatmapDto,
  type UpdateMappoolDto,
} from '@osutourney/contracts/features';
import { beatmaps, editions, mappools, staffMembers, users, type DbPair } from '@osutourney/database';
import { createQueue } from '@osutourney/queue';
import { createJobRun, updateJobRun } from '@osutourney/jobs';
import { and, asc, eq, inArray, or } from 'drizzle-orm';
import type { OsuBeatmapClient, OsuBeatmapLookup } from './osu-beatmap-fetcher.js';
import { ratingMods } from './star-ratings.js';
import {
  InvalidPoolerError,
  attachPooler,
  distinctPoolers,
  isActivePooler,
  type PoolerView,
} from './poolers.js';
import { DomainError } from '@osutourney/domain-kit';

import { patchMappoolRules } from './infrastructure/writes.js';
export * from './pack.js';
export * from './pack-sweep.js';
export * from './infrastructure/writes.js';
export class MappoolService {
  private readonly queue;
  readonly suggestions: MappoolSuggestions;
  private replayService?: MappoolReplays;
  private releaseImages: (urls: readonly unknown[]) => Promise<void> = async () => {};

  constructor(
    private readonly db: DbPair,
    redisUrl: string,
    private readonly audit: AuditRecorder,
    private readonly wasPlayed: PlayHistory,
    private readonly osuBeatmaps?: OsuBeatmapClient,
  ) {
    this.queue = createQueue(QUEUE_NAMES.mappoolGeneratePack, redisUrl);
    this.suggestions = new MappoolSuggestions(db, audit, wasPlayed, (poolId, input) => this.describeForPool(poolId, input));
  }

  /** Replays need blob storage, which only the API has. */
  useReplayStore(store: ReplayStore) {
    this.replayService = new MappoolReplays(
      this.db, store, this.audit, async (id) => this.osuBeatmaps?.checksum(id),
    );
  }

  /** Told which cover stopped being used, to delete it if nothing else mentions it. */
  useImageRelease(release: (urls: readonly unknown[]) => Promise<void>) {
    this.releaseImages = release;
  }

  get replays(): MappoolReplays {
    if (!this.replayService) throw new Error('Replay storage is not configured');
    return this.replayService;
  }

  private async describeForPool(poolId: number, input: { osuBeatmapId: number; slot: string; mods: string[] }) {
    const gamemode = await this.gamemodeOfMappool(poolId);
    const { fields, mode } = await this.enrichFromOsu(input, gamemode);
    assertPlayable(mode, gamemode);
    // Cover and stats, for the card of the proposal and of the map once selected.
    const details = await this.osuBeatmaps?.lookupBeatmap(input.osuBeatmapId).catch(() => undefined);
    const { coverUrl, beatmapSetId, songUrl, duration, bpm, cs, ar, od, hp, maxCombo } = details ?? {};
    const metadata = { coverUrl, beatmapSetId, songUrl, duration, bpm, cs, ar, od, hp, maxCombo };
    return { ...fields, metadata: withMapMode(metadata, mode) };
  }

  /**
   * `publishedOnly` serves the public site; each pool carries its distinct `poolers`.
   * Pass `includeBeatmaps` to embed beatmap rows (view REST / site-bundle) and avoid
   * client N+1 against `GET /site/mappools/:id/beatmaps`.
   */
  async list(
    edition_id: number,
    options: { publishedOnly?: boolean; includeBeatmaps?: boolean } = {},
  ) {
    const pools = await this.db.dbRead.select().from(mappools)
      .where(options.publishedOnly
        ? and(eq(mappools.edition_id, edition_id), eq(mappools.published, true))
        : eq(mappools.edition_id, edition_id))
      .orderBy(asc(mappools.createdAt));
    if (!pools.length) return [];
    const maps = await this.db.dbRead.select().from(beatmaps)
      .where(inArray(beatmaps.mappool_id, pools.map((pool) => pool.id)))
      .orderBy(asc(beatmaps.index));
    const poolersById = await this.loadPoolers(maps);
    const gamemode = await this.gamemodeOfEdition(edition_id);
    const byPool = new Map<number, typeof maps>();
    for (const map of maps) {
      const list = byPool.get(map.mappool_id!) ?? [];
      list.push(map);
      byPool.set(map.mappool_id!, list);
    }
    return pools.map((pool) => {
      const poolMaps = byPool.get(pool.id) ?? [];
      const coverUrl = readStoredCover(pool) ?? coverFromBeatmaps(poolMaps);
      return {
        ...pool,
        gamemode,
        coverUrl,
        beatmapCount: poolMaps.length,
        slotTallies: slotTalliesFromBeatmaps(poolMaps),
        poolers: distinctPoolers(poolMaps, poolersById),
        ...(options.includeBeatmaps
          ? { beatmaps: poolMaps.map((map) => ({ ...attachPooler(map, poolersById), mappool_id: pool.id, gamemode })) }
          : {}),
      };
    });
  }

  async get(id: number) {
    const [mappool] = await this.db.dbRead.select().from(mappools).where(eq(mappools.id, id)).limit(1);
    if (!mappool) throw DomainError.notFound('Mappool not found');
    const maps = await this.listBeatmaps(id);
    const coverUrl = readStoredCover(mappool) ?? coverFromBeatmaps(maps.beatmaps);
    return { ...mappool, gamemode: maps.gamemode, coverUrl, beatmaps: maps.beatmaps, poolers: maps.poolers };
  }

  async editionOfPool(id: number): Promise<number | null> {
    const [row] = await this.db.dbRead.select({ edition_id: mappools.edition_id }).from(mappools)
      .where(eq(mappools.id, id)).limit(1);
    return row?.edition_id ?? null;
  }

  async editionOfSuggestion(id: number): Promise<number | null> {
    const poolId = await this.suggestions.poolOf(id);
    return poolId == null ? null : this.editionOfPool(poolId);
  }

  private async gamemodeOfEdition(edition_id: number): Promise<string> {
    const [edition] = await this.db.dbRead.select({ gamemode: editions.gamemode }).from(editions)
      .where(eq(editions.id, edition_id)).limit(1);
    return edition?.gamemode ?? 'osu';
  }

  private async gamemodeOfMappool(mappool_id: number): Promise<string> {
    const [edition] = await this.db.dbRead.select({ gamemode: editions.gamemode }).from(mappools)
      .innerJoin(editions, eq(editions.id, mappools.edition_id))
      .where(eq(mappools.id, mappool_id)).limit(1);
    return edition?.gamemode ?? 'osu';
  }

  /**
   * Beatmaps in pool order, each with its `pooler` and the `gamemode` of the edition (the mode of the
   * map itself is `metadata.mode`), plus the pool's distinct pooler list.
   */
  async listBeatmaps(mappool_id: number) {
    const [maps, gamemode] = await Promise.all([
      this.db.dbRead.select().from(beatmaps)
        .where(eq(beatmaps.mappool_id, mappool_id)).orderBy(asc(beatmaps.index)),
      this.gamemodeOfMappool(mappool_id),
    ]);
    const poolersById = await this.loadPoolers(maps);
    return {
      gamemode,
      // Read by pool, so they have one: only retired maps do not.
      beatmaps: maps.map((map) => ({ ...attachPooler(map, poolersById), mappool_id, gamemode })),
      poolers: distinctPoolers(maps, poolersById),
    };
  }

  private async loadPoolers(maps: ReadonlyArray<{ pooler_id: number | null }>): Promise<Map<number, PoolerView>> {
    const ids = [...new Set(maps.flatMap((map) => (map.pooler_id == null ? [] : [map.pooler_id])))];
    if (!ids.length) return new Map();
    const rows = await this.db.dbRead.select({
      id: users.id,
      name: users.username,
      avatarUrl: users.avatarUrl,
      countryCode: users.countryCode,
    }).from(users).where(inArray(users.id, ids));
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** The credited pooler must be an active mappooler of the pool's edition. */
  private async assertPooler(mappool_id: number, pooler_id: number | null | undefined) {
    if (pooler_id == null) return;
    const [staff] = await this.db.dbRead.select({ active: staffMembers.active, roles: staffMembers.roles })
      .from(staffMembers)
      .innerJoin(mappools, eq(mappools.edition_id, staffMembers.edition_id))
      .where(and(eq(mappools.id, mappool_id), eq(staffMembers.user_id, pooler_id)))
      .limit(1);
    if (!isActivePooler(staff)) throw new InvalidPoolerError();
  }

  async create(input: CreateMappoolDto) {
    const [created] = await this.db.dbWrite.insert(mappools).values(input).returning();
    if (!created) throw new Error('Mappool could not be created');
    await this.audit({ action: 'mappool.create', entityType: 'mappool', entityId: String(created.id), after: created });
    return created;
  }

  async update(id: number, input: UpdateMappoolDto) {
    const [before] = await this.db.dbRead.select().from(mappools).where(eq(mappools.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Mappool not found');
    const [updated] = await this.db.dbWrite.update(mappools)
      .set({ ...input, updatedAt: new Date() }).where(eq(mappools.id, id)).returning();
    await this.audit({ action: 'mappool.update', entityType: 'mappool', entityId: String(id), before, after: updated });
    const previous = asRecord(before.rules);
    const next = asRecord(updated?.rules);
    if (previous.coverUrl !== next.coverUrl) await this.releaseImages([previous.coverUrl]);
    return updated;
  }

  async remove(id: number) {
    for (const map of await this.db.dbWrite.select({ id: beatmaps.id }).from(beatmaps)
      .where(or(eq(beatmaps.mappool_id, id), eq(beatmaps.retired_from_mappool_id, id)))) {
      if (await this.wasPlayed(this.db.dbWrite, map.id)) {
        throw DomainError.conflict('This pool was already played: it cannot be deleted', 'BEATMAP_PLAYED');
      }
    }
    const [deleted] = await this.db.dbWrite.delete(mappools).where(eq(mappools.id, id)).returning();
    if (!deleted) throw DomainError.notFound('Mappool not found');
    await this.audit({ action: 'mappool.delete', entityType: 'mappool', entityId: String(id), before: deleted });
    await this.releaseImages([asRecord(deleted.rules).coverUrl]);
    return deleted;
  }

  async setVisibility(id: number, published: boolean) {
    const [before] = await this.db.dbRead.select().from(mappools).where(eq(mappools.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Mappool not found');
    const [updated] = await this.db.dbWrite.update(mappools)
      .set({ published, updatedAt: new Date() }).where(eq(mappools.id, id)).returning();
    await this.audit({ action: 'mappool.set_visibility', entityType: 'mappool', entityId: String(id), before, after: updated });
    return updated;
  }

  async lookupOsuBeatmap(osuBeatmapId: number): Promise<OsuBeatmapLookup> {
    if (!this.osuBeatmaps) throw new Error('osu! lookup is not configured');
    return this.osuBeatmaps.lookupBeatmap(osuBeatmapId);
  }

  private async enrichFromOsu(input: {
    osuBeatmapId: number;
    title?: string | null;
    artist?: string | null;
    difficulty?: string | null;
    mapper?: string | null;
    slot: string;
    mods?: unknown;
  }, gamemode: string) {
    if (!this.osuBeatmaps) return { fields: {} };
    try {
      const snap = await this.osuBeatmaps.resolveBeatmap(
        input.osuBeatmapId,
        ratingMods(input.slot, input.mods),
        gamemode,
      );
      return {
        mode: snap.mode,
        fields: {
          title: input.title ?? snap.title ?? null,
          artist: input.artist ?? snap.artist ?? null,
          difficulty: input.difficulty ?? snap.difficulty ?? null,
          mapper: input.mapper ?? snap.mapper ?? null,
          starRating: snap.starRating ?? null,
          starRatingMods: snap.starRatingMods ?? null,
        },
      };
    } catch (error) {
      console.warn(JSON.stringify({
        service: 'mappool',
        level: 'warn',
        message: 'osu beatmap enrich failed',
        beatmapId: input.osuBeatmapId,
        error: error instanceof Error ? error.message : String(error),
      }));
      return { fields: {} };
    }
  }

  async addBeatmap(dto: CreateBeatmapDto & Partial<SlotTakeoverDto>) {
    const { replace = false, reason, ...input } = dto;
    // Credit the actor when they are an active mappooler; otherwise leave uncredited.
    let pooler_id = input.pooler_id ?? null;
    try {
      await this.assertPooler(input.mappool_id, pooler_id);
    } catch (error) {
      if (!(error instanceof InvalidPoolerError)) throw error;
      pooler_id = null;
    }
    const gamemode = await this.gamemodeOfMappool(input.mappool_id);
    const { fields, mode } = await this.enrichFromOsu(input, gamemode);
    assertPlayable(mode, gamemode);
    const [created] = await withPoolLock(this.db.dbWrite, input.mappool_id, async (tx) => {
      await takeSlot(tx, this.wasPlayed, input.mappool_id, input.slot, { replace, reason });
      return tx.insert(beatmaps).values({
        ...input,
        ...fields,
        metadata: withMapMode(input.metadata, mode),
        pooler_id,
      }).returning();
    });
    if (!created) throw new Error('Beatmap could not be created');
    await this.audit({ action: 'beatmap.create', entityType: 'beatmap', entityId: String(created.id), after: created });
    return created;
  }

  async getBeatmap(id: number) {
    const [row] = await this.db.dbRead.select().from(beatmaps).where(eq(beatmaps.id, id)).limit(1);
    if (!row) throw DomainError.notFound('Beatmap not found');
    return row;
  }

  async updateBeatmap(id: number, input: UpdateBeatmapDto) {
    const [before] = await this.db.dbRead.select().from(beatmaps).where(eq(beatmaps.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Beatmap not found');
    if (input.pooler_id != null && input.pooler_id !== before.pooler_id) {
      await this.assertPooler(before.mappool_id!, input.pooler_id);
    }
    const next = { ...before, ...input };
    const poolId = before.mappool_id;
    if (poolId == null) throw DomainError.conflict('This map is no longer in the pool');
    const mapChanged = next.osuBeatmapId !== before.osuBeatmapId;
    const modsChanged = ratingMods(next.slot, next.mods).join() !== ratingMods(before.slot, before.mods).join();
    const slotChanged = next.slot.toUpperCase() !== before.slot.toUpperCase();
    // What was played keeps being what it was; only how it is described can be corrected.
    if ((mapChanged || modsChanged || slotChanged) && await this.wasPlayed(this.db.dbWrite, id)) {
      throw DomainError.conflict('This map was already played: replace it instead of editing it', 'BEATMAP_PLAYED');
    }
    // The saved rating is of the old map or mods: drop it, so the worker retries if osu! fails now.
    let osuFields = {};
    if (mapChanged || modsChanged) {
      const gamemode = await this.gamemodeOfMappool(poolId);
      const { fields, mode } = await this.enrichFromOsu(next, gamemode);
      if (mapChanged) assertPlayable(mode, gamemode);
      osuFields = {
        ...(mapChanged ? { starRating: null } : {}),
        starRatingMods: null,
        ...fields,
        ...(mapChanged || mode ? { metadata: withMapMode(next.metadata, mode) } : {}),
      };
    }
    const [updated] = await withPoolLock(this.db.dbWrite, poolId, async (tx) => {
      if (slotChanged) await takeSlot(tx, this.wasPlayed, poolId, next.slot, { replace: false }, id);
      return tx.update(beatmaps)
        .set({ ...input, ...osuFields, updatedAt: new Date() }).where(eq(beatmaps.id, id)).returning();
    });
    await this.audit({ action: 'beatmap.update', entityType: 'beatmap', entityId: String(id), before, after: updated });
    return updated;
  }

  async removeBeatmap(id: number, reason?: string) {
    const current = await this.getBeatmap(id);
    const poolId = current.mappool_id;
    if (poolId == null) throw DomainError.conflict('This map is no longer in the pool');
    const outcome = await withPoolLock(this.db.dbWrite, poolId, (tx) => removeFromPool(tx, this.wasPlayed, current, reason));
    await this.audit({
      action: outcome === 'retired' ? 'beatmap.retire' : 'beatmap.delete',
      entityType: 'beatmap', entityId: String(id), before: current, metadata: reason ? { reason } : undefined,
    });
    return current;
  }

  async enqueueGeneratePack(mappool_id: number) {
    await this.get(mappool_id);
    const event_id = randomUUID();
    const [run] = await createJobRun(this.db.dbWrite, {
      jobName: QUEUE_NAMES.mappoolGeneratePack,
      status: 'queued',
      input: { mappool_id, event_id },
    });
    if (!run) throw new Error('Job run could not be created');
    await patchMappoolRules(this.db.dbWrite, mappool_id, { mappackStatus: 'building', mappackError: null });
    const payload: MappoolPackJob = { event_id, mappool_id, job_run_id: run.id };
    const job = await this.queue.add(QUEUE_NAMES.mappoolGeneratePack, payload, { jobId: event_id })
      // No job means no worker to end it: a pool left as "building" could never be asked again.
      .catch(async (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        await patchMappoolRules(this.db.dbWrite, mappool_id, { mappackStatus: 'failed', mappackError: message.slice(0, 200) });
        await updateJobRun(this.db.dbWrite, run.id, { status: 'failed', error: message, finishedAt: new Date() });
        throw error;
      });
    await updateJobRun(this.db.dbWrite, run.id, { jobId: String(job.id) });
    await this.audit({ action: 'mappool.generate_pack.enqueue', entityType: 'mappool', entityId: String(mappool_id), after: payload });
    return { ...run, jobId: String(job.id) };
  }
}

/** Only osu! maps can be converted: a taiko one has no use in a mania edition. */
function assertPlayable(mapMode: string | undefined, gamemode: string) {
  if (canPlayBeatmap(mapMode, gamemode)) return;
  throw DomainError.invalid(`This is a ${mapMode} map and the edition is ${gamemode}`, 'BEATMAP_MODE_MISMATCH');
}

function withMapMode(metadata: unknown, mode: string | undefined): Record<string, unknown> {
  const { mode: _previous, ...rest } = asRecord(metadata);
  return mode ? { ...rest, mode } : rest;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** Compact slot prefix tallies for mappool list cards (NM:3, HD:2…). */
function slotTalliesFromBeatmaps(maps: Array<{ slot?: string | null }>): Array<{ prefix: string; count: number }> {
  const counts = new Map<string, number>();
  for (const map of maps) {
    const slot = String(map.slot ?? '').trim().toUpperCase();
    if (!slot) continue;
    const prefix = slot.replace(/\d+$/, '') || slot;
    counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([prefix, count]) => ({ prefix, count }));
}

function beatmapCoverUrl(map: { metadata?: unknown; slot?: string | null }): string | null {
  const meta = asRecord(map.metadata);
  const cover = meta.coverUrl ?? meta.cover_url;
  return typeof cover === 'string' && cover.trim() ? cover.trim() : null;
}

/** Prefer TB cover, else first map by index/slot order. */
function coverFromBeatmaps(maps: Array<{ metadata?: unknown; slot?: string | null }>): string | null {
  if (!maps.length) return null;
  const tb = maps.find((map) => String(map.slot ?? '').toUpperCase().startsWith('TB'));
  return beatmapCoverUrl(tb ?? maps[0]!) ?? null;
}

function readStoredCover(pool: { rules?: unknown }): string | null {
  const rules = asRecord(pool.rules);
  const cover = rules.coverUrl ?? rules.cover_url;
  return typeof cover === 'string' && cover.trim() ? cover.trim() : null;
}

export { InvalidPoolerError, POOLER_ROLE } from './poolers.js';
export type { PoolerView } from './poolers.js';
export { ratingMods, refreshPendingStarRatings } from './star-ratings.js';
export { createOsuBeatmapFetcher } from './osu-beatmap-fetcher.js';
export type { OsuBeatmapClient, OsuBeatmapLookup, OsuBeatmapSnapshot } from './osu-beatmap-fetcher.js';
export * from './infrastructure/mappool-reads.js';

export { parseOsr, osrAccuracy, osrMods } from './osr.js';
export type { ReplayStore } from './replays.js';
