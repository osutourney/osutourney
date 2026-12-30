import { describe, expect, it, vi } from 'vitest';
import { MappoolSuggestions } from './suggestions.js';

describe('MappoolSuggestions.add', () => {
  it('keeps what the map tests next to what osu! said of it', async () => {
    const insert = vi.fn(async () => ({ id: 1 }));
    const suggestions = new MappoolSuggestions({ suggestions: { insert } } as never, async () => {}, async () => ({ metadata: { bpm: 180 } }), { profiles: async () => [] });

    await suggestions.add(3, { osuBeatmapId: 5, slot: 'NM1', mods: [], note: 'good find', comment: 'Stamina' }, 9);

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      note: 'good find', metadata: { bpm: 180, comment: 'Stamina' },
    }));
  });
});
