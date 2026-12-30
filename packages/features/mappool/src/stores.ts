/**
 * What mappool needs from its tables. The rules depend on this; `infrastructure/` answers it.
 * A `lock` method runs the callback with the writes of one transaction.
 */
import type { jobRuns } from '@osutourney/database/jobs';
import type {
  beatmapReplays,
  beatmaps,
  mappackFiles,
  mappools,
  mappoolSuggestions,
} from '@osutourney/database/mappool';
import type { MappackStatePatch } from '@osutourney/contracts/mappool-rules';

export type PoolRow = typeof mappools.$inferSelect;
export type NewPool = typeof mappools.$inferInsert;
export type BeatmapRow = typeof beatmaps.$inferSelect;
export type NewBeatmap = typeof beatmaps.$inferInsert;
export type SuggestionRow = typeof mappoolSuggestions.$inferSelect;
export type NewSuggestion = typeof mappoolSuggestions.$inferInsert;
export type ReplayRow = typeof beatmapReplays.$inferSelect;
export type NewReplay = typeof beatmapReplays.$inferInsert;
export type PackFileRow = typeof mappackFiles.$inferSelect;
export type NewPackFile = typeof mappackFiles.$inferInsert;
export type JobRunRow = typeof jobRuns.$inferSelect;
export type NewJobRun = typeof jobRuns.$inferInsert;

/** The writes of one pool, made while nobody else changes it. */
export type PoolTx = {
  /** The map that holds a slot (upper case) of the pool, leaving `exceptId` out. */
  occupant(mappoolId: number, slot: string, exceptId?: number): Promise<BeatmapRow | undefined>;
  /** Whether a map is part of the history of a match. */
  wasPlayed(beatmapId: number): Promise<boolean>;
  /** Highest place taken in the pool, -1 when it is empty. */
  lastIndex(mappoolId: number): Promise<number>;
  insertBeatmap(values: NewBeatmap): Promise<BeatmapRow | undefined>;
  updateBeatmap(id: number, values: Partial<NewBeatmap>): Promise<BeatmapRow | undefined>;
  deleteBeatmap(id: number): Promise<void>;
};

export type PoolStore = {
  pool(id: number): Promise<PoolRow | undefined>;
  editionOfPool(id: number): Promise<number | null>;
  /** Oldest first. */
  poolsOfEdition(editionId: number, publishedOnly: boolean): Promise<PoolRow[]>;
  insertPool(values: NewPool): Promise<PoolRow | undefined>;
  updatePool(id: number, values: Partial<NewPool>): Promise<PoolRow | undefined>;
  deletePool(id: number): Promise<PoolRow | undefined>;
  /** Writes only the named keys of `rules`. */
  setMappackState(id: number, patch: MappackStatePatch): Promise<void>;
  beatmap(id: number): Promise<BeatmapRow | undefined>;
  /** In pool order. */
  beatmapsOfPool(mappoolId: number): Promise<BeatmapRow[]>;
  /** In pool order. */
  beatmapsOfPools(mappoolIds: number[]): Promise<BeatmapRow[]>;
  /** Ids of the maps of the pool, with the ones retired from it. */
  beatmapIdsEverIn(mappoolId: number): Promise<number[]>;
  wasPlayed(beatmapId: number): Promise<boolean>;
  /** Changes to a pool are made one at a time, so two poolers cannot fill the same slot. */
  lock<T>(mappoolId: number, work: (tx: PoolTx) => Promise<T>): Promise<T>;
};

export type SuggestionStore = {
  /** Newest first. */
  ofPool(mappoolId: number): Promise<SuggestionRow[]>;
  poolOf(id: number): Promise<number | null>;
  find(mappoolId: number, id: number): Promise<SuggestionRow | undefined>;
  insert(values: NewSuggestion): Promise<SuggestionRow | undefined>;
  delete(mappoolId: number, id: number): Promise<SuggestionRow | undefined>;
};

export type ReplayRows = {
  /** Best score first. */
  ofMap(mappoolId: number, osuBeatmapId: number): Promise<ReplayRow[]>;
  find(mappoolId: number, id: number): Promise<ReplayRow | undefined>;
  /** `undefined` when that file is already there. */
  insert(values: NewReplay): Promise<ReplayRow | undefined>;
  /** `false` when another request deleted it first. */
  delete(mappoolId: number, id: number): Promise<boolean>;
  isSelected(mappoolId: number, osuBeatmapId: number): Promise<boolean>;
  isProposed(mappoolId: number, osuBeatmapId: number): Promise<boolean>;
};

export type UnratedMap = { id: number; osuBeatmapId: number; slot: string; mods: unknown; edition_id: number };

export type RatingStore = {
  /** Maps without a rating that were not touched since `before`, oldest first. */
  unrated(before: Date, limit: number): Promise<UnratedMap[]>;
  /** False when the map, its slot or its rating changed meanwhile. */
  save(
    map: Pick<UnratedMap, 'id' | 'osuBeatmapId' | 'slot'>,
    stars: { starRating?: number; starRatingMods?: number },
    mode: string | undefined,
  ): Promise<boolean>;
};

export type PackRows = {
  poolOsuIds(mappoolId: number): Promise<number[]>;
  /** The stored copy of a set, marked in use so the sweep leaves it alone. */
  claim(beatmapsetId: number, version: string): Promise<PackFileRow | undefined>;
  /** The stored file with these bytes, now of this version and marked in use. */
  claimSame(beatmapsetId: number, sha256: string, version: string): Promise<PackFileRow | undefined>;
  /** `undefined` when another build stored the set first. */
  insertFile(values: NewPackFile): Promise<PackFileRow | undefined>;
  /** All or none. */
  replacePackFiles(mappoolId: number, fileIds: number[]): Promise<void>;
  /** Pools that hold a pack. */
  packedPools(): Promise<Array<{ id: number; edition_id: number; mappackStatus: string | null }>>;
  dropPackFiles(mappoolId: number): Promise<void>;
  setMappackState(mappoolId: number, patch: MappackStatePatch): Promise<void>;
  /** Forgets, in one statement, the files no pack holds and unused since `before`. */
  deleteUnused(before: Date): Promise<PackFileRow[]>;
  /** Puts a forgotten file back, unless its set was stored again. */
  restoreFile(file: PackFileRow): Promise<void>;
};

export type JobStore = {
  create(values: NewJobRun): Promise<JobRunRow | undefined>;
  update(id: number, values: Partial<NewJobRun>): Promise<void>;
};

export type MappoolStore = {
  pools: PoolStore;
  suggestions: SuggestionStore;
  replays: ReplayRows;
  ratings: RatingStore;
  packs: PackRows;
  jobs: JobStore;
};
