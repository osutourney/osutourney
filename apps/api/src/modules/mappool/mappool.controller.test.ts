import { describe, expect, it, vi } from 'vitest';
import { MappoolController } from './mappool.controller.js';

const maps = [{ osuBeatmapId: 1, mapper: 'someone' }, { osuBeatmapId: 2, mapper: 'Mapper Me' }];

function controller(capabilities: string[], published = false) {
  const service = {
    editionOfPool: vi.fn(async () => 7),
    get: vi.fn(async (_id: number, visible?: (rows: typeof maps) => Promise<typeof maps>) => ({
      published,
      beatmaps: visible ? await visible(maps) : maps,
    })),
  };
  const permissions = { getAccess: vi.fn(async () => ({ capabilities })) };
  const reads = { osuName: vi.fn(async () => 'mapper me') };
  return new MappoolController(service as never, {} as never, permissions as never, reads as never);
}

const request = { userId: '3' } as never;

describe('GET /mappools/:id', () => {
  it('hides the maps of a draft pool from staff with no job on it', async () => {
    await expect(controller(['readDashboard']).get('5', request)).resolves.toMatchObject({ beatmaps: [] });
  });

  it('shows a mapper only their own maps', async () => {
    const pool = await controller(['modifyOwnMappedBeatmaps']).get('5', request);
    expect(pool.beatmaps).toEqual([maps[1]]);
  });

  it('shows every map once the pool is published', async () => {
    const pool = await controller(['readDashboard'], true).get('5', request);
    expect(pool.beatmaps).toEqual(maps);
  });
});
