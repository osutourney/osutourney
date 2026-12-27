import { describe, expect, it } from 'vitest';
import { computeTeamRecords, summarizeStars } from './summaries.js';

describe('summarizeStars', () => {
  it('returns average and range, ignoring unknown ratings', () => {
    expect(summarizeStars([5.1, null, 5.4, undefined, 5.25])).toEqual({
      count: 3,
      average: 5.25,
      min: 5.1,
      max: 5.4,
    });
  });

  it('is empty without ratings', () => {
    expect(summarizeStars([])).toEqual({ count: 0, average: null, min: null, max: null });
  });
});

describe('computeTeamRecords', () => {
  const rounds = [
    { id: 1, index: 1, name: 'Round of 32' },
    { id: 2, index: 2, name: 'Round of 16' },
  ];

  it('counts finished matches only and tracks the latest round', () => {
    const records = computeTeamRecords(
      [
        { round_id: 1, home_team_id: 10, away_team_id: 20, winner_team_id: 10, status: 'completed' },
        { round_id: 2, home_team_id: 10, away_team_id: 30, winner_team_id: null, status: 'scheduled' },
        { round_id: 1, home_team_id: 30, away_team_id: 40, winner_team_id: 30, status: 'finished' },
      ],
      rounds,
    );
    const byTeam = new Map(records.map((r) => [r.team_id, r]));
    expect(byTeam.get(10)).toMatchObject({ wins: 1, losses: 0, currentRound: { id: 2, name: 'Round of 16' } });
    expect(byTeam.get(20)).toMatchObject({ wins: 0, losses: 1, currentRound: { id: 1, name: 'Round of 32' } });
    expect(byTeam.get(30)).toMatchObject({ wins: 1, losses: 0, currentRound: { id: 2, name: 'Round of 16' } });
  });

  it('keeps teams whose match has no round', () => {
    const [record] = computeTeamRecords(
      [{ round_id: null, home_team_id: 5, away_team_id: null, winner_team_id: null, status: 'scheduled' }],
      rounds,
    );
    expect(record).toEqual({ team_id: 5, wins: 0, losses: 0, currentRound: null });
  });
});
