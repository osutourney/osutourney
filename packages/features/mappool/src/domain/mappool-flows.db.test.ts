/** What every mappool use case answers and leaves in the database. Opt in with TEST_DATABASE_URL. */
import { wasMapPlayed } from '@osutourney/competition';
import { createDb, type Database } from '@osutourney/database';
import { matches, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { jobRuns } from '@osutourney/database/jobs';
import {
  beatmapReplays,
  beatmaps,
  mappackFiles,
  mappoolPackFiles,
  mappools,
  mappoolSuggestions,
} from '@osutourney/database/mappool';
import { tournaments } from '@osutourney/database/tournament';
import { asc, getTableName, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildMappack, clearStarRatingsOfEdition, createMappoolStore, listBeatmapsByIds, listBeatmapsByOsuIds, listBeatmapsOfPools,
  listEditionPools, listPoolBeatmaps, listPoolsByIds, listPoolsOfRounds, listPublishedPools, mappoolImageColumns,
  mappoolResourceParent, MappoolService, setMappackState, readMappool, readPoolPlace, refreshPendingStarRatings,
  sweepMappacks, updateMappool, type MappoolDirectory, type OsuBeatmapClient,
  listPackFiles, readPackPool,
} from '../index.js';
import { osrFile } from './osr.fixture.js';

const queue = vi.hoisted(() => ({ calls: [] as unknown[], fail: false }));
vi.mock('@osutourney/queue', async (original) => ({
  ...await original<object>(),
  createQueue: () => ({
    add: async (...args: unknown[]) => {
      queue.calls.push(args);
      if (queue.fail) throw new Error('queue is down');
      return { id: 'job-1' };
    },
  }),
}));

const url = process.env.TEST_DATABASE_URL;
const then = (minute: number) => new Date(Date.UTC(2020, 0, 1, 0, minute));

const directory: MappoolDirectory = {
  profiles: async (ids) => ids.filter((id) => id <= 3).map((id) => ({
    id, name: `user${id}`, avatarUrl: `a${id}`, countryCode: 'MX',
  })),
  editionGamemodes: async (ids) => new Map(ids.map((id) => [id, id === 2 ? 'taiko' : 'osu'])),
  staffMember: async (_edition, userId) => ({
    1: { active: true, roles: ['mappooler'] },
    2: { active: false, roles: ['mappooler'] },
    3: { active: true, roles: ['host'] },
  } as const)[userId as 1],
};

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users, job_runs, mappack_files restart identity cascade`);
  await db.insert(users).values([1, 2, 3, 4].map((id) => ({ discordId: `d${id}`, username: `user${id}` })));
  await db.insert(tournaments).values({ main_guild_id: 'g1', name: 'Cup', shortName: 'CUP' });
  await db.insert(editions).values([
    { tournament_id: 1, index: 1, name: 'Osu' },
    { tournament_id: 1, index: 2, name: 'Taiko', gamemode: 'taiko' },
    { tournament_id: 1, index: 3, name: 'Empty' },
  ]);
  await db.insert(rounds).values({ index: 1, name: 'QF' });
  const old = (minute: number) => ({ createdAt: then(minute), updatedAt: then(minute) });
  await db.insert(mappools).values([
    { edition_id: 1, round_id: 1, name: 'QF', published: true, rules: { coverUrl: 'uploads/qf.png' }, ...old(1) },
    { edition_id: 1, name: 'SF', ...old(2) },
    { edition_id: 2, name: 'Taiko QF', published: true, ...old(3) },
  ]);
  await db.insert(beatmaps).values([
    { mappool_id: 1, osuBeatmapId: 101, slot: 'NM1', index: 0, title: 'One', pooler_id: 1, metadata: { coverUrl: 'c101' }, ...old(4) },
    { mappool_id: 1, osuBeatmapId: 102, slot: 'NM2', index: 1, pooler_id: 2, starRating: 4, starRatingMods: 4, ...old(5) },
    { mappool_id: 1, osuBeatmapId: 103, slot: 'TB', index: 2, pooler_id: 1, metadata: { cover_url: ' c103 ' }, ...old(6) },
    { mappool_id: 1, osuBeatmapId: 104, slot: 'HD1', index: 3, title: 'Played', starRating: 5, starRatingMods: 5.5, ...old(7) },
    { mappool_id: 2, osuBeatmapId: 105, slot: 'NM1', index: 0, ...old(8) },
    { mappool_id: null, retired_from_mappool_id: 2, osuBeatmapId: 106, slot: 'NM2', index: 1, retiredAt: then(9), retiredReason: 'old', ...old(9) },
    { mappool_id: 3, osuBeatmapId: 107, slot: 'NM1', index: 0, ...old(10) },
  ]);
  // Map 4 was banned in a draft: it is part of the history.
  await db.insert(matches).values({ edition_id: 1, result: { bans: [{ beatmap_id: '4' }] } });
}

/** The seeded rows are of 2020 and the replay fixture of one instant: any other date is the clock. */
const isFixed = (date: string) => date.startsWith('2020-') || date.startsWith('2027-01-02T03:04:05');

/** Random ids and the clock change between runs; nothing else may. */
function stable(value: unknown): unknown {
  if (value instanceof Date) return isFixed(value.toISOString()) ? value.toISOString() : '<now>';
  if (typeof value === 'string') {
    return value
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>')
      .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g, (date) => (isFixed(date) ? date : '<now>'));
  }
  if (Buffer.isBuffer(value)) return `<${value.length} bytes>`;
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stable(item)]));
  }
  return value;
}

describe.skipIf(!url)('mappool use cases (real Postgres)', () => {
  let db: Database;
  let audits: unknown[];
  let effects: unknown[];
  const audit = async (entry: unknown) => { audits.push(stable(entry)); };
  const note = (...entry: unknown[]) => { effects.push(stable(entry)); };

  const osu = {
    resolveBeatmap: async (id: number, mods: string[], gamemode: string) => {
      note('osu.resolve', id, mods, gamemode);
      if (id >= 900) throw new Error('osu is down');
      return {
        mode: id === 300 ? 'taiko' : 'osu', title: `T${id}`, artist: `A${id}`, difficulty: 'Extra', mapper: 'M',
        starRating: 5, starRatingMods: mods.length ? 6 : 5,
      };
    },
    lookupBeatmap: async (id: number) => {
      note('osu.lookup', id);
      if (id >= 900) throw new Error('osu is down');
      return { id, beatmapSetId: id * 10, coverUrl: `cover${id}`, bpm: 180, duration: 90, ar: 9 };
    },
    checksum: async (id: number) => (id >= 900 ? undefined : 'A'.repeat(32)),
  } as unknown as OsuBeatmapClient;
  const replayStore = {
    put: async (path: string, body: Buffer, type?: string) => { note('replay.put', path, body, type); },
    publicUrl: (path: string) => `/uploads/${path}`,
    delete: async (path: string) => { note('replay.delete', path); },
  };

  const mappoolStore = () => createMappoolStore({ dbRead: db, dbWrite: db }, wasMapPlayed);
  const service = (client: OsuBeatmapClient | undefined = osu) => {
    const built = new MappoolService(mappoolStore(), 'redis://unused', audit, directory, client);
    built.useReplayStore(replayStore);
    built.useImageRelease(async (urls) => { note('release', urls); });
    return built;
  };
  const bare = (client?: OsuBeatmapClient) =>
    new MappoolService(mappoolStore(), 'redis://unused', audit, directory, client);
  const ratings = (options: Parameters<typeof refreshPendingStarRatings>[4]) =>
    refreshPendingStarRatings(mappoolStore(), osu, audit, directory, options);
  const build = (poolId: number, sources: Parameters<typeof buildMappack>[2], store: Parameters<typeof buildMappack>[3]) =>
    buildMappack(mappoolStore(), poolId, sources, store);
  const sweep = (
    store: Parameters<typeof sweepMappacks>[1], policy: Parameters<typeof sweepMappacks>[2], now?: Date,
  ) => sweepMappacks(mappoolStore(), store, policy, now);
  const reads = () => ({
    readMappool: (id: number) => readMappool(db, id),
    listPoolBeatmaps: (id: number) => listPoolBeatmaps(db, id),
    listEditionPools: (id: number) => listEditionPools(db, id),
    listPoolsOfRounds: (ids: number[]) => listPoolsOfRounds(db, ids),
    listPoolsByIds: (ids: number[]) => listPoolsByIds(db, ids),
    listBeatmapsByIds: (ids: number[]) => listBeatmapsByIds(db, ids),
    listBeatmapsOfPools: (ids: number[]) => listBeatmapsOfPools(db, ids),
    listBeatmapsByOsuIds: (ids: number[]) => listBeatmapsByOsuIds(db, ids),
    mappoolResourceParent: (kind: 'mappool' | 'beatmap', id: number) => mappoolResourceParent(db, kind, id),
    readPoolPlace: (id: number) => readPoolPlace(db, id),
    listPublishedPools: (ids: number[]) => listPublishedPools(db, ids),
    listPackFiles: (id: number) => listPackFiles(db, id),
    readPackPool: (id: number) => readPackPool(db, id),
  });

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
    audits = [];
    effects = [];
    queue.calls = [];
    queue.fail = false;
    vi.spyOn(console, 'warn').mockImplementation((...args) => { note('warn', ...args); });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  /** Runs each step and notes its answer or refusal, then everything that was written. */
  async function record(steps: Array<[string, () => unknown]>) {
    const answers: unknown[] = [];
    for (const [name, run] of steps) {
      try {
        answers.push([name, stable(await run())]);
      } catch (error) {
        const failure = error as { code?: string; kind?: string; message: string };
        answers.push([name, { error: failure.code, kind: failure.kind, message: failure.message.split('\n')[0] }]);
      }
    }
    const tables: Record<string, unknown> = {};
    for (const table of [mappools, beatmaps, mappoolSuggestions, beatmapReplays, mappackFiles, jobRuns]) {
      tables[getTableName(table)] = stable(await db.select().from(table).orderBy(asc(table.id)));
    }
    tables.mappool_pack_files = await db.select().from(mappoolPackFiles)
      .orderBy(asc(mappoolPackFiles.mappool_id), asc(mappoolPackFiles.file_id));
    return { answers, audits, effects, queued: stable(queue.calls), tables };
  }

  it('reads pools and their maps', async () => {
    const pools = service();
    expect(await record([
      ['list', () => pools.list(1)],
      ['list published', () => pools.list(1, { publishedOnly: true })],
      ['list with maps', () => pools.list(1, { includeBeatmaps: true })],
      ['list taiko', () => pools.list(2)],
      ['list empty', () => pools.list(3)],
      ['get', () => pools.get(1)],
      ['get another', () => pools.get(2)],
      ['get missing', () => pools.get(99)],
      ['maps', () => pools.listBeatmaps(1)],
      ['maps of no pool', () => pools.listBeatmaps(99)],
      ['edition of pool', () => pools.editionOfPool(3)],
      ['edition of no pool', () => pools.editionOfPool(99)],
      ['edition of no suggestion', () => pools.editionOfSuggestion(99)],
      ['map', () => pools.getBeatmap(1)],
      ['missing map', () => pools.getBeatmap(99)],
      ['lookup', () => pools.lookupOsuBeatmap(101)],
      ['lookup unconfigured', () => bare().lookupOsuBeatmap(101)],
      ['replays unconfigured', () => bare().replays],
    ])).toMatchSnapshot();
  });

  it('answers the reads other modules ask for', async () => {
    const read = reads();
    expect(await record([
      ['pool', () => read.readMappool(1)],
      ['no pool', () => read.readMappool(99)],
      ['pool maps', () => read.listPoolBeatmaps(1)],
      ['edition pools', () => read.listEditionPools(1)],
      ['round pools', () => read.listPoolsOfRounds([1])],
      ['no rounds', () => read.listPoolsOfRounds([])],
      ['pools by id', () => read.listPoolsByIds([3, 1])],
      ['no ids', () => read.listPoolsByIds([])],
      ['maps by id', () => read.listBeatmapsByIds([6, 1])],
      ['no map ids', () => read.listBeatmapsByIds([])],
      ['maps of pools', () => read.listBeatmapsOfPools([1, 2])],
      ['no pool ids', () => read.listBeatmapsOfPools([])],
      ['maps by osu id', () => read.listBeatmapsByOsuIds([106, 101])],
      ['no osu ids', () => read.listBeatmapsByOsuIds([])],
      ['parent of pool', () => read.mappoolResourceParent('mappool', 3)],
      ['parent of map', () => read.mappoolResourceParent('beatmap', 7)],
      ['parent of retired map', () => read.mappoolResourceParent('beatmap', 6)],
      ['pool place', () => read.readPoolPlace(1)],
      ['published', () => read.listPublishedPools([1, 2])],
      ['published of none', () => read.listPublishedPools([])],
      ['pack pool', () => read.readPackPool(1)],
      ['no pack pool', () => read.readPackPool(99)],
      ['no pack files', () => read.listPackFiles(1)],
      ['image columns', () => mappoolImageColumns.map(([table, columns]) => [
        getTableName(table as typeof mappools), (columns as Array<{ name: string }>).map((column) => column.name),
      ])],
    ])).toMatchSnapshot();
  });

  it('writes what other modules ask for', async () => {
    expect(await record([
      ['update', () => updateMappool(db, 1, { name: 'Renamed' }).returning()],
      ['update keeping the clock', () => updateMappool(db, 2, { status: 'ready', updatedAt: then(30) })],
      ['patch', () => setMappackState(db, 1, { mappackStatus: 'ready', mappackMaps: '1' }).returning()],
      ['patch missing', () => setMappackState(db, 99, { mappackStatus: 'ready' }).returning()],
      ['clear ratings', () => clearStarRatingsOfEdition(db, 1)],
    ])).toMatchSnapshot();
  });

  it('creates, changes and deletes pools', async () => {
    const pools = service();
    expect(await record([
      ['create', () => pools.create({ edition_id: 1, name: 'F', rules: { coverUrl: 'uploads/f.png' } } as never)],
      ['rename', () => pools.update(1, { name: 'Quarter' })],
      ['new cover', () => pools.update(1, { rules: { coverUrl: 'uploads/new.png' } })],
      ['update missing', () => pools.update(99, { name: 'x' })],
      ['publish', () => pools.setVisibility(2, true)],
      ['hide', () => pools.setVisibility(2, false)],
      ['publish missing', () => pools.setVisibility(99, true)],
      ['delete a played pool', () => pools.remove(1)],
      ['delete', () => pools.remove(2)],
      ['delete again', () => pools.remove(2)],
    ])).toMatchSnapshot();
  });

  it('keeps one map per slot when maps are added, changed and taken out', async () => {
    const pools = service();
    expect(await record([
      ['add', () => pools.addBeatmap({ mappool_id: 2, osuBeatmapId: 200, slot: 'HD1', index: 2, mods: [], pooler_id: 1, metadata: { note: 'n' } } as never)],
      ['add credits nobody', () => pools.addBeatmap({ mappool_id: 2, osuBeatmapId: 201, slot: 'HR1', index: 3, mods: [], pooler_id: 2, title: 'Mine' } as never)],
      ['add while osu is down', () => pools.addBeatmap({ mappool_id: 2, osuBeatmapId: 900, slot: 'DT1', index: 4, mods: [] } as never)],
      ['add without osu', () => bare().addBeatmap({ mappool_id: 2, osuBeatmapId: 202, slot: 'FM1', index: 5, mods: [] } as never)],
      ['add of another mode', () => pools.addBeatmap({ mappool_id: 2, osuBeatmapId: 300, slot: 'NM3', index: 6, mods: [] } as never)],
      ['add to a taken slot', () => pools.addBeatmap({ mappool_id: 1, osuBeatmapId: 203, slot: 'nm1', index: 7, mods: [] } as never)],
      ['replace', () => pools.addBeatmap({ mappool_id: 1, osuBeatmapId: 203, slot: 'nm1', index: 7, mods: [], replace: true } as never)],
      ['replace a played one', () => pools.addBeatmap({ mappool_id: 1, osuBeatmapId: 204, slot: 'HD1', index: 8, mods: [], replace: true } as never)],
      ['replace with reason', () => pools.addBeatmap({ mappool_id: 1, osuBeatmapId: 204, slot: 'HD1', index: 8, mods: [], replace: true, reason: 'broken' } as never)],
      ['describe', () => pools.updateBeatmap(2, { title: 'Two' })],
      ['other map', () => pools.updateBeatmap(2, { osuBeatmapId: 205 })],
      ['other mods', () => pools.updateBeatmap(3, { slot: 'HD2' })],
      ['other map while osu is down', () => pools.updateBeatmap(2, { osuBeatmapId: 901 })],
      ['other map of another mode', () => pools.updateBeatmap(2, { osuBeatmapId: 300 })],
      ['mods of another mode map', () => pools.updateBeatmap(7, { slot: 'HR1' })],
      ['into a taken slot', () => pools.updateBeatmap(3, { slot: 'NM2' })],
      ['pooler who is not', () => pools.updateBeatmap(3, { pooler_id: 3 })],
      ['same pooler', () => pools.updateBeatmap(2, { pooler_id: 2 })],
      ['new pooler', () => pools.updateBeatmap(2, { pooler_id: 1 })],
      ['update missing', () => pools.updateBeatmap(99, {})],
      ['update retired', () => pools.updateBeatmap(6, { title: 'x' })],
      ['remove', () => pools.removeBeatmap(2)],
      ['remove retired', () => pools.removeBeatmap(6)],
      ['remove missing', () => pools.removeBeatmap(99)],
      ['remove with reason', () => pools.removeBeatmap(5, 'unused')],
    ])).toMatchSnapshot();
  });

  it('refuses to change what was played', async () => {
    const pools = service();
    expect(await record([
      ['change the map', () => pools.updateBeatmap(4, { osuBeatmapId: 205 })],
      ['change the slot', () => pools.updateBeatmap(4, { slot: 'HD2' })],
      ['describe it', () => pools.updateBeatmap(4, { title: 'Still played' })],
      ['remove without reason', () => pools.removeBeatmap(4)],
      ['remove with reason', () => pools.removeBeatmap(4, 'broken')],
      ['delete its pool', () => pools.remove(1)],
    ])).toMatchSnapshot();
  });

  it('collects suggestions and selects them', async () => {
    const pools = service();
    const { suggestions } = pools;
    expect(await record([
      ['add', () => suggestions.add(2, { osuBeatmapId: 400, slot: 'NM1', mods: [], comment: 'nice', note: 'n' } as never, 1)],
      ['add another', () => suggestions.add(2, { osuBeatmapId: 401, slot: 'HD1', mods: ['HD'] } as never, 4)],
      ['add while osu is down', () => suggestions.add(2, { osuBeatmapId: 902, slot: 'HR1', mods: [] } as never, 1)],
      ['add of another mode', () => suggestions.add(2, { osuBeatmapId: 300, slot: 'HR1', mods: [] } as never, 1)],
      ['add without osu', () => bare().suggestions.add(1, { osuBeatmapId: 402, slot: 'HD1', mods: [] } as never, 1)],
      ['list', () => suggestions.list(2)],
      ['list empty', () => suggestions.list(3)],
      ['pool of', () => suggestions.poolOf(1)],
      ['pool of nothing', () => suggestions.poolOf(99)],
      ['edition of', () => pools.editionOfSuggestion(1)],
      ['select on a taken slot', () => suggestions.select(2, 1, { replace: false })],
      ['select replacing', () => suggestions.select(2, 1, { replace: true })],
      ['select free slot', () => suggestions.select(2, 2, { replace: false })],
      ['select with index', () => suggestions.select(2, 3, { replace: false, index: 9 })],
      ['select played slot', () => suggestions.select(1, 4, { replace: true })],
      ['select of another pool', () => suggestions.select(1, 1, { replace: true })],
      ['remove of another pool', () => suggestions.remove(1, 1)],
      ['remove', () => suggestions.remove(2, 1)],
      ['remove again', () => suggestions.remove(2, 1)],
    ])).toMatchSnapshot();
  });

  it('keeps replays of the maps of a pool', async () => {
    const pools = service();
    const { replays } = pools;
    await db.insert(mappoolSuggestions).values({ mappool_id: 1, osuBeatmapId: 500, slot: 'NM3', createdAt: then(1), updatedAt: then(1) });
    await db.insert(mappoolSuggestions).values({ mappool_id: 1, osuBeatmapId: 903, slot: 'NM4', createdAt: then(1), updatedAt: then(1) });
    expect(await record([
      ['add selected', () => replays.add(1, 101, osrFile({}), 1)],
      ['add proposed', () => replays.add(1, 500, osrFile({ player: 'x'.repeat(80), n100: 3, mods: 8 }), 4)],
      ['duplicate', () => replays.add(1, 101, osrFile({}), 2)],
      ['other map', () => replays.add(1, 101, osrFile({ md5: 'c'.repeat(32) }), 1)],
      ['other mode', () => replays.add(1, 101, osrFile({ mode: 3 }), 1)],
      ['osu cannot confirm', () => replays.add(1, 903, osrFile({}), 1)],
      ['not in pool', () => replays.add(1, 999, osrFile({}), 1)],
      ['no pool', () => replays.add(99, 101, osrFile({}), 1)],
      ['not a replay', () => replays.add(1, 101, Buffer.from('no'), 1)],
      ['list', () => replays.list(1, 101)],
      ['list proposed', () => replays.list(1, 500)],
      ['list empty', () => replays.list(2, 101)],
      ['remove of another pool', () => replays.remove(2, 1, 1, true)],
      ['remove by a stranger', () => replays.remove(1, 1, 2, false)],
      ['remove by host', () => replays.remove(1, 1, 2, true)],
      ['remove by uploader', () => replays.remove(1, 2, 4, false)],
    ])).toMatchSnapshot();
  });

  it('queues a mappack, and leaves it failed when the queue is down', async () => {
    const pools = service();
    expect(await record([
      ['enqueue', () => pools.enqueueGeneratePack(1)],
      ['enqueue missing', () => pools.enqueueGeneratePack(99)],
      ['queue down', () => { queue.fail = true; return pools.enqueueGeneratePack(2); }],
    ])).toMatchSnapshot();
  });

  it('fills the ratings still unknown', async () => {
    await db.execute(sql`update beatmaps set osu_beatmap_id = 904 where id = 3`);
    expect(await record([
      ['too recent', () => ratings({ now: then(20), pause: async () => {} })],
      ['refresh', () => ratings({ pause: async (ms) => { note('pause', ms); } })],
    ])).toMatchSnapshot();
  });

  it('builds, shares and sweeps mappacks', async () => {
    let made = 0;
    const store = {
      put: async (path: string, body: Buffer, type?: string) => { note('pack.put', path, body, type); },
      delete: async (path: string) => {
        note('pack.delete', path);
        if (made > 0) { made -= 1; throw new Error('storage said no'); }
      },
    };
    const sets: Record<number, number | null> = { 101: 10, 102: 10, 103: 11, 104: 12, 105: 10, 106: null };
    const sources = (version: string, byte = 1) => ({
      describe: async (id: number) => ({ beatmapSetId: sets[id], setUpdatedAt: version, artist: 'A/B', title: `S${sets[id]}?` }),
      download: async (setId: number) => { note('download', setId); return new Uint8Array([0x50, 0x4b, setId, byte]); },
    });
    const later = () => new Date(Date.now() + 2 * 60 * 60_000);
    const read = reads();
    expect(await record([
      ['empty pool', () => build(99, sources('1'), store)],
      ['build', () => build(1, sources('1'), store)],
      ['build shares', () => build(2, sources('1'), store)],
      ['same bytes, new date', () => build(2, sources('2'), store)],
      ['new bytes', () => build(2, sources('3', 2), store)],
      ['no set', () => { sets[105] = null; return build(2, sources('4'), store); }],
      ['files', () => read.listPackFiles(1)],
      ['keep', () => sweep(store, async () => 'keep', later())],
      ['pause', () => sweep(store, async () => 'pause', later())],
      ['pause again', () => sweep(store, async () => 'pause', later())],
      ['resume', () => sweep(store, async () => 'keep')],
      ['drop, storage fails once', () => { made = 1; return sweep(store, async (edition) => { note('policy', edition); return 'drop'; }, later()); }],
      ['retry', () => sweep(store, async () => 'drop', later())],
    ])).toMatchSnapshot();
  });
});
