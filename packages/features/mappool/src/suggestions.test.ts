import { describe, expect, it, vi } from 'vitest';
import { MappoolSuggestions } from './suggestions.js';

describe('MappoolSuggestions.add', () => {
  it('keeps what the map tests next to what osu! said of it', async () => {
    const values = vi.fn(() => ({ returning: async () => [{ id: 1 }] }));
    const db = { dbWrite: { insert: () => ({ values }) } };
    const suggestions = new MappoolSuggestions(db as never, async () => {}, async () => false, async () => ({ metadata: { bpm: 180 } }), { profiles: async () => [] });

    await suggestions.add(3, { osuBeatmapId: 5, slot: 'NM1', mods: [], note: 'good find', comment: 'Stamina' }, 9);

    expect(values).toHaveBeenCalledWith(expect.objectContaining({
      note: 'good find', metadata: { bpm: 180, comment: 'Stamina' },
    }));
  });
});
