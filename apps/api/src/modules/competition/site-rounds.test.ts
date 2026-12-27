import { describe, expect, it } from 'vitest';
import { activeRounds, inActiveRounds, publicMatches, publicRounds } from './site-rounds.js';

const rounds = [
  { id: 1, settings: { enabled: true } },
  { id: 2, settings: { enabled: false } },
  { id: 3, settings: null },
];

describe('site rounds', () => {
  it('shows only the rounds that are not turned off', () => {
    expect(activeRounds(rounds).map((round) => round.id)).toEqual([1, 3]);
  });

  it('drops what belongs to a round turned off and keeps what has no round', () => {
    const rows = [{ id: 'a', round_id: 1 }, { id: 'b', round_id: 2 }, { id: 'c', round_id: null }];
    expect(inActiveRounds(rows, rounds).map((row) => row.id)).toEqual(['a', 'c']);
  });

  it('hides qualifier seeds until the round statistics are public', () => {
    const round = (statsVisibility?: string) => ({
      id: 1, settings: { code: 'qualifiers', statsVisibility, qualifier: { standings: [] } },
    });
    expect(publicRounds([round()])[0]?.settings).not.toHaveProperty('qualifier');
    expect(publicRounds([round('public')])[0]?.settings).toHaveProperty('qualifier');
  });

  it('keeps hidden matches out as well', () => {
    const rows = [{ id: 'a', round_id: 1, result: { hidden: true } }, { id: 'b', round_id: 1, result: {} }];
    const visible = publicMatches(rows, rounds).map((row) => row.id);
    expect(visible).toContain('b');
    expect(visible).not.toContain('a');
  });
});
