import { describe, expect, it } from 'vitest';
import { teamSheetPreferenceSchema, upsertTeamSheetVoteSchema } from './features.js';

describe('teamSheetPreferenceSchema', () => {
  it('accepts ban, protect and pick', () => {
    expect(teamSheetPreferenceSchema.parse('ban')).toBe('ban');
    expect(teamSheetPreferenceSchema.parse('protect')).toBe('protect');
    expect(teamSheetPreferenceSchema.parse('pick')).toBe('pick');
  });

  it('allows pick votes through the contract', () => {
    expect(
      upsertTeamSheetVoteSchema.parse({
        player_id: '1',
        beatmap_id: '2',
        vote: 'pick',
      }).vote,
    ).toBe('pick');
  });
});
