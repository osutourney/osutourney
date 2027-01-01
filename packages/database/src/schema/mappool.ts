import { bigint, boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { fkColumn, idColumn, timestamps } from './common.js';
import { editions } from './edition.js';
import { users } from './identity.js';
import { rounds } from './competition.js';

export const mappools = pgTable('mappools', {
  id: idColumn(),
  edition_id: fkColumn('edition_id').notNull().references(() => editions.id, { onDelete: 'cascade' }),
  round_id: fkColumn('round_id').references(() => rounds.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 128 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('draft'),
  rules: jsonb('rules').notNull().default({}),
  /** Showcase videos and stream links, as `contracts` `mappoolLinksSchema`. */
  links: jsonb('links').notNull().default({}),
  published: boolean('published').notNull().default(false),
  /** State of the zip with the maps; only the mappack build and sweep write it. */
  mappackStatus: varchar('mappack_status', { length: 16 }),
  mappackError: text('mappack_error'),
  /** Which maps the zip was built from. */
  mappackMaps: text('mappack_maps'),
  ...timestamps(),
}, (t) => [index('mappools_edition_id_idx').on(t.edition_id)]);

export const beatmaps = pgTable('beatmaps', {
  id: idColumn(),
  /** Null once a played map is replaced: it leaves the pool and keeps its results. */
  mappool_id: fkColumn('mappool_id').references(() => mappools.id, { onDelete: 'cascade' }),
  retired_from_mappool_id: fkColumn('retired_from_mappool_id').references(() => mappools.id, { onDelete: 'cascade' }),
  retiredAt: timestamp('retired_at', { withTimezone: true }),
  retiredReason: text('retired_reason'),
  osuBeatmapId: integer('osu_beatmap_id').notNull(),
  slot: varchar('slot', { length: 16 }).notNull(),
  index: integer('index').notNull(),
  title: text('title'),
  artist: text('artist'),
  difficulty: text('difficulty'),
  mapper: text('mapper'),
  /** Staff member (role mappooler) who picked this map for the pool. */
  pooler_id: fkColumn('pooler_id').references(() => users.id, { onDelete: 'set null' }),
  mods: jsonb('mods').notNull().default([]),
  /** The draft cannot ban this map. */
  unbannable: boolean('unbannable').notNull().default(false),
  /** The draft cannot protect this map. */
  unprotectable: boolean('unprotectable').notNull().default(false),
  /** Base star rating from osu! API (no mods). */
  starRating: doublePrecision('star_rating'),
  /** Star rating with slot mods applied (osu attributes); null until known, the worker retries. */
  starRatingMods: doublePrecision('star_rating_mods'),
  metadata: jsonb('metadata').notNull().default({}),
  ...timestamps(),
}, (t) => [
  uniqueIndex('beatmaps_mappool_slot_index_idx').on(t.mappool_id, t.slot, t.index),
  index('beatmaps_osu_beatmap_id_idx').on(t.osuBeatmapId),
  index('beatmaps_pooler_id_idx').on(t.pooler_id),
  index('beatmaps_retired_from_idx').on(t.retired_from_mappool_id),
]);

/** Maps proposed for a pool. The same slot and the same map may be proposed many times. */
export const mappoolSuggestions = pgTable('mappool_suggestions', {
  id: idColumn(),
  mappool_id: fkColumn('mappool_id').notNull().references(() => mappools.id, { onDelete: 'cascade' }),
  osuBeatmapId: integer('osu_beatmap_id').notNull(),
  slot: varchar('slot', { length: 16 }).notNull(),
  mods: jsonb('mods').notNull().default([]),
  title: text('title'),
  artist: text('artist'),
  difficulty: text('difficulty'),
  mapper: text('mapper'),
  starRating: doublePrecision('star_rating'),
  starRatingMods: doublePrecision('star_rating_mods'),
  metadata: jsonb('metadata').notNull().default({}),
  note: text('note'),
  suggested_by: fkColumn('suggested_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps(),
}, (t) => [index('mappool_suggestions_mappool_id_idx').on(t.mappool_id, t.createdAt)]);

/** Header data of an uploaded `.osr`; the file itself is in blob storage. */
export const beatmapReplays = pgTable('beatmap_replays', {
  id: idColumn(),
  mappool_id: fkColumn('mappool_id').notNull().references(() => mappools.id, { onDelete: 'cascade' }),
  osuBeatmapId: integer('osu_beatmap_id').notNull(),
  uploaded_by: fkColumn('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  playerName: varchar('player_name', { length: 64 }).notNull(),
  mode: integer('mode').notNull(),
  mods: integer('mods').notNull(),
  n300: integer('n300').notNull(),
  n100: integer('n100').notNull(),
  n50: integer('n50').notNull(),
  geki: integer('geki').notNull(),
  katu: integer('katu').notNull(),
  miss: integer('miss').notNull(),
  score: integer('score').notNull(),
  maxCombo: integer('max_combo').notNull(),
  perfect: boolean('perfect').notNull(),
  accuracy: doublePrecision('accuracy').notNull(),
  playedAt: timestamp('played_at', { withTimezone: true }).notNull(),
  storageKey: text('storage_key').notNull(),
  fileHash: varchar('file_hash', { length: 64 }).notNull(),
  ...timestamps(),
}, (t) => [uniqueIndex('beatmap_replays_file_idx').on(t.mappool_id, t.osuBeatmapId, t.fileHash)]);

export const mappoolSchema = { mappools, beatmaps, mappoolSuggestions, beatmapReplays };

/** One `.osz` in blob storage, shared by every mappack that holds that set. */
export const mappackFiles = pgTable('mappack_files', {
  id: idColumn(),
  beatmapsetId: integer('beatmapset_id').notNull(),
  /** When osu! says the set last changed: the same value means the stored file still serves. */
  version: varchar('version', { length: 40 }).notNull(),
  sha256: varchar('sha256', { length: 64 }).notNull(),
  path: text('path').notNull(),
  fileName: text('file_name').notNull(),
  size: bigint('size', { mode: 'number' }).notNull(),
  /** Last time a build took it: an unreferenced file is kept a while after that. */
  usedAt: timestamp('used_at', { withTimezone: true }).notNull().defaultNow(),
  ...timestamps(),
}, (t) => [uniqueIndex('mappack_files_set_version_idx').on(t.beatmapsetId, t.version)]);

/** The files of each pool's mappack. */
export const mappoolPackFiles = pgTable('mappool_pack_files', {
  mappool_id: fkColumn('mappool_id').notNull().references(() => mappools.id, { onDelete: 'cascade' }),
  file_id: fkColumn('file_id').notNull().references(() => mappackFiles.id),
}, (t) => [
  primaryKey({ columns: [t.mappool_id, t.file_id] }),
  index('mappool_pack_files_file_idx').on(t.file_id),
]);
