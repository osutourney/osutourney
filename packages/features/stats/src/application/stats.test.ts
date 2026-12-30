import { describe, expect, it } from 'vitest';
import { countHeadToHeadWins } from '../index.js';

describe('head-to-head stats', () => {
  it('counts wins for both teams', () => {
    const rows = [
      { home_team_id: 'a', away_team_id: 'b', winner_team_id: 'a' },
      { home_team_id: 'b', away_team_id: 'a', winner_team_id: 'b' },
      { home_team_id: 'a', away_team_id: 'b', winner_team_id: 'a' },
    ];
    expect(countHeadToHeadWins(rows, 'a', 'b')).toMatchObject({
      teamAWins: 2,
      teamBWins: 1,
      matches: 3,
    });
  });

  it('includes up to five recent match ids in input order', () => {
    const rows = Array.from({ length: 6 }, (_, index) => ({
      id: `match-${index + 1}`,
      home_team_id: 'a',
      away_team_id: 'b',
      winner_team_id: index % 2 ? 'b' : 'a',
    }));
    expect(countHeadToHeadWins(rows, 'a', 'b').recentMatchIds).toEqual([
      'match-1', 'match-2', 'match-3', 'match-4', 'match-5',
    ]);
  });
});
