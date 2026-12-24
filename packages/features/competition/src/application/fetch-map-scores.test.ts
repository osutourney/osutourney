import { describe, expect, it, vi } from 'vitest';
import { fetchLatestMapScores } from './fetch-map-scores.js';

describe('fetchLatestMapScores', () => {
  it('uses latest game scores with Score win condition', async () => {
    const getMatch = vi.fn().mockResolvedValue({
      match: { id: '99' },
      games: [
        {
          id: 1,
          beatmap_id: '100',
          scores: [{ user_id: '1', score: 500, mods: ['HD'] }],
        },
        {
          id: 2,
          beatmap_id: '200',
          scores: [{ user_id: '1', score: 900_000, mods: [] }],
        },
      ],
    });
    const rows = await fetchLatestMapScores({ getMatch }, '99', { winCondition: 'Score' });
    expect(getMatch).toHaveBeenCalledWith('99');
    expect(rows).toEqual([
      expect.objectContaining({ osuId: '1', score: 900_000, mods: [] }),
    ]);
  });

  it('filters by beatmapId when provided', async () => {
    const getMatch = vi.fn().mockResolvedValue({
      match: { id: '1' },
      games: [
        { id: 1, beatmap_id: '111', scores: [{ user_id: '2', score: 10 }] },
        { id: 2, beatmap_id: '222', scores: [{ user_id: '2', score: 20 }] },
      ],
    });
    const rows = await fetchLatestMapScores({ getMatch }, '1', { beatmapId: '111' });
    expect(rows[0]?.score).toBe(10);
  });

  it('waits for the game instead of taking another one', async () => {
    const getMatch = vi.fn().mockResolvedValue({
      match: { id: '1' },
      games: [{ id: 7, beatmap_id: '111', scores: [{ user_id: '2', score: 10 }] }],
    });
    await expect(fetchLatestMapScores({ getMatch }, '1', { beatmapId: '222' })).resolves.toEqual([]);
    await expect(fetchLatestMapScores({ getMatch }, '1', {
      beatmapId: '111', countedGameIds: new Set(['7']),
    })).resolves.toEqual([]);
  });

  it('returns empty when match has no games', async () => {
    const getMatch = vi.fn().mockResolvedValue({ match: { id: '1' }, games: [] });
    await expect(fetchLatestMapScores({ getMatch }, '1')).resolves.toEqual([]);
  });

  it('maps Accuracy win condition (missing → 0)', async () => {
    const getMatch = vi.fn().mockResolvedValue({
      match: { id: '1' },
      games: [{
        id: 1,
        beatmap_id: '5',
        scores: [
          { user_id: 'a', score: 1, accuracy: 0.98 },
          { user_id: 'b', score: 1 },
        ],
      }],
    });
    const rows = await fetchLatestMapScores({ getMatch }, '1', { winCondition: 'Accuracy' });
    // Accuracy stored as fraction*1e6 for ranking compare
    expect(rows.find((r) => r.osuId === 'a')?.score).toBe(980_000);
    expect(rows.find((r) => r.osuId === 'b')?.score).toBe(0);
  });
});
