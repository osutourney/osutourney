import type { DbPair } from '@osutourney/database';
import { describe, expect, it, vi } from 'vitest';
import { RevealService, slideSeedsFromTemplate } from './index.js';

describe('generateSlides', () => {
  it('creates N slides from N mappool beatmaps', async () => {
    const maps = Array.from({ length: 3 }, (_, index) => ({
      id: `map-${index}`,
      mappool_id: 'pool',
      osuBeatmapId: 100 + index,
      slot: 'NM',
      index,
      title: `Title ${index}`,
      artist: null,
      difficulty: null,
      mapper: null,
      mods: [],
      metadata: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    const readResults = [[{ id: 'reveal', mappool_id: 'pool' }], maps];
    const dbRead = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => {
            const result = readResults.shift() ?? [];
            return {
              limit: vi.fn(async () => result),
              orderBy: vi.fn(async () => result),
            };
          }),
        })),
      })),
    };
    const dbWrite = {
      transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run({
        delete: vi.fn(() => ({ where: vi.fn(async () => undefined) })),
        insert: vi.fn(() => ({
          values: vi.fn((values: unknown[]) => ({ returning: vi.fn(async () => values) })),
        })),
      })),
    };
    const service = new RevealService(
      { dbRead, dbWrite } as unknown as DbPair,
      vi.fn(async () => undefined),
    );
    await expect(service.generateSlides('reveal')).resolves.toHaveLength(3);
  });
});

describe('slideSeedsFromTemplate', () => {
  it('creates typed team roster slides', () => {
    const reveal = { id: 'reveal', edition_id: 'edition', name: 'Roster Reveal' };
    const team = { id: 'team', name: 'A Team', seed: 1 };
    const player = { id: 'player', user_id: 'user', team_id: 'team' };
    const slides = slideSeedsFromTemplate('TeamRoster', reveal as never, [team as never], [player as never]);
    expect(slides).toEqual([
      expect.objectContaining({ type: 'team-roster', content: expect.objectContaining({ team_id: 'team' }) }),
    ]);
  });

  it('builds MapPool and Schedule vista slides', () => {
    const reveal = { id: 'reveal', edition_id: 'edition', name: 'Show' };
    const mapSlides = slideSeedsFromTemplate('MapPool', reveal as never, [], [], {
      maps: [{ id: 'm1', slot: 'NM1', title: 'Song', osuBeatmapId: 1, index: 0, artist: null, difficulty: null, mapper: null, mods: [], metadata: {}, mappool_id: 'p', createdAt: new Date(), updatedAt: new Date() }] as never,
    });
    expect(mapSlides[0]).toEqual(expect.objectContaining({ type: 'beatmap' }));
    const schedule = slideSeedsFromTemplate('Schedule', reveal as never, [], [], {
      schedule: [{ id: 'match-1', status: 'scheduled', scheduledAt: new Date('2026-01-01'), home_team_id: 'a', away_team_id: 'b' }],
    });
    expect(schedule[0]).toEqual(expect.objectContaining({ type: 'schedule-match' }));
  });
});
