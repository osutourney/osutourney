import { describe, expect, it } from 'vitest';
import { seedsToCsv } from '../infrastructure/export-seeds.js';

describe('seeds CSV', () => {
  it('writes a row per team with two columns per map', () => {
    const csv = seedsToCsv({
      edition_id: 1,
      rounds: [{
        round_id: 5, round_name: 'Qualifiers', division_id: 2, division_name: 'Main', seeding_method: 'zipf', final: true,
        maps: [{ key: '100', osu_beatmap_id: 100, slot: 'NM1', title: null, artist: null, difficulty: null }],
        teams: [{
          team_id: 7, name: '=Alpha, Inc', logo_url: null, countries: ['MX', 'AR'], seed: 1, advances: true,
          seeding_score: 0.5, total_score: 900, average_score: 900, average_map_seed: 1, maps_played: 1,
          maps: [{ slot: 'NM1', osu_beatmap_id: 100, score: 900, seed: 1 }], players: [],
        }],
      }],
    });
    const [header, row] = csv.replace('\uFEFF', '').trim().split('\n');
    expect(header!.endsWith('maps_played,players,NM1 score,NM1 seed')).toBe(true);
    expect(row).toBe('Qualifiers,Main,true,1,7,"\'=Alpha, Inc",,MX;AR,true,zipf,0.5,900,900,1,1,,900,1');
  });
});
