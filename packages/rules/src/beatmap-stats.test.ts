import { describe, expect, it } from 'vitest';
import { canPlayBeatmap, isConvertedBeatmap, playedBeatmapStats } from './beatmap-stats.js';
import { mpCommandsForBeatmap } from '@osutourney/slots';
import { mpMapBlock } from './referee-helpers.js';

const base = { bpm: 180, duration: 150, cs: 4, ar: 9, od: 8, hp: 5 };

describe('playedBeatmapStats', () => {
  it('keeps the base stats without fixed mods', () => {
    for (const slot of ['NM1', 'HD2', 'FM1', 'TB']) expect(playedBeatmapStats(base, slot)).toEqual({ ...base, keys: null });
  });

  it('speeds the map up with DT', () => {
    expect(playedBeatmapStats(base, 'DT1')).toEqual({ bpm: 270, duration: 100, keys: null, cs: 4, ar: 10.33, od: 9.78, hp: 5 });
  });

  it('caps HR at 10 and halves with EZ', () => {
    expect(playedBeatmapStats(base, 'HR1')).toEqual({ ...base, keys: null, cs: 5.2, ar: 10, od: 10, hp: 7 });
    expect(playedBeatmapStats(base, 'EZ1')).toEqual({ ...base, keys: null, cs: 2, ar: 4.5, od: 4, hp: 2.5 });
  });

  it('uses the chosen mods in custom slots', () => {
    expect(playedBeatmapStats(base, 'SP1', ['HR', 'DT'])).toMatchObject({ bpm: 270, ar: 11, cs: 5.2 });
  });

  it('reads old keys and leaves unknown values alone', () => {
    expect(playedBeatmapStats({ BPM: '120', total_length: 90, ar: 'variable' }, 'DT1'))
      .toEqual({ bpm: 180, duration: 60, keys: null, cs: null, ar: 'variable', od: null, hp: null });
  });
});

describe('game modes', () => {
  it('uses the hit window of taiko, which has no CS or AR', () => {
    expect(playedBeatmapStats({ ...base, od: 5 }, 'DT1', [], 'taiko'))
      .toEqual({ bpm: 270, duration: 100, keys: null, cs: null, ar: null, od: 8.89, hp: 5 });
  });

  it('has no OD in catch', () => {
    expect(playedBeatmapStats(base, 'HR1', [], 'fruits')).toMatchObject({ cs: 5.2, ar: 10, od: null, hp: 7 });
  });

  it('shows the keys of a mania map, whatever the mods, and its own OD', () => {
    expect(playedBeatmapStats({ ...base, mode: 'mania' }, 'HR1', [], 'mania'))
      .toMatchObject({ keys: 4, cs: null, ar: null, od: 8 });
    expect(playedBeatmapStats({ ...base, mode: 'osu' }, 'NM1', [], 'mania').keys).toBeNull();
  });

  it('only converts osu! maps', () => {
    expect(isConvertedBeatmap('osu', 'mania')).toBe(true);
    expect(isConvertedBeatmap('mania', 'mania')).toBe(false);
    expect(canPlayBeatmap('osu', 'taiko')).toBe(true);
    expect(canPlayBeatmap('taiko', 'mania')).toBe(false);
    expect(canPlayBeatmap('taiko', 'osu')).toBe(false);
    expect(canPlayBeatmap(undefined, 'mania')).toBe(true);
  });

  it('loads the map in the mode of the edition', () => {
    expect(mpCommandsForBeatmap(5, 'DT1', { mode: 3 })).toBe('# DT1\n!mp map 5 3\n!mp mods DT');
    expect(mpCommandsForBeatmap(5, 'DT1', { mode: 0 })).toBe('# DT1\n!mp map 5\n!mp mods DT');
    expect(mpMapBlock({ beatmapId: 5, slot: 'HD1', mode: 1 })).toBe('!mp map 5 1\n!mp mods HD NF');
  });
});
