import { describe, expect, it, vi } from 'vitest';
import { resolveImportPayload } from './import-osu-scores.js';

describe('resolveImportPayload', () => {
  it('passes through normalized games without a fetcher', async () => {
    const result = await resolveImportPayload({
      match: { id: '123' },
      games: [{
        id: 1,
        beatmap_id: '456',
        scores: [{ user_id: '9', score: 1234 }],
      }],
    });
    expect(result.payload.match.id).toBe('123');
    expect(result.payload.games[0]?.scores[0]?.user_id).toBe('9');
  });

  it('maps raw events with the match id from the body', async () => {
    const result = await resolveImportPayload({
      match: { id: 7 },
      events: [{ id: 1, beatmap_id: 2, scores: [] }],
    });
    expect(result.payload.match.id).toBe('7');
  });

  it('fetches by osuMatchId and preserves the lobby link when requested', async () => {
    const getMatch = vi.fn(async () => ({
      match: { id: 55 },
      games: [{ id: 1, beatmap_id: 10, scores: [] }],
    }));
    const result = await resolveImportPayload(
      { osuMatchId: '55', linkOnly: true },
      { getMatch },
    );
    expect(getMatch).toHaveBeenCalledWith('55');
    expect(result.payload.match.id).toBe('55');
    expect(result.linked?.osuLobbyUrl).toBe('https://osu.ppy.sh/matches/55');
  });

  it('requires a fetcher when only an id is supplied', async () => {
    await expect(resolveImportPayload({ osuMatchId: '55' })).rejects.toThrow(/fetcher/);
  });
});
