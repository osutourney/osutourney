import { describe, expect, it } from 'vitest';
import { nodesFedBy } from './match-corrections.js';

const node = (id: number, index: number, next: number | null = null, loser: number | null = null, side = 'winners') =>
  ({ id, index, next_node_id: next, loser_next_node_id: loser, state: { side } });

describe('nodesFedBy', () => {
  it('returns the winner and the loser destination', () => {
    const tree = [node(1, 0, 3, 4), node(2, 1, 3, 4), node(3, 2), node(4, 3, 3)];
    expect(nodesFedBy(tree[0]!, tree)).toEqual([3, 4]);
  });

  it('never locks the last match of a linked bracket', () => {
    const tree = [node(1, 0, 3), node(2, 1, 3), node(3, 2)];
    expect(nodesFedBy(tree[2]!, tree)).toEqual([]);
  });

  it('uses the position only in brackets without links', () => {
    const tree = [node(1, 1), node(2, 2), node(3, 3)];
    expect(nodesFedBy(tree[2]!, tree)).toEqual([1]);
  });

  it('leaves group matches to the round check', () => {
    const group = node(1, 0, null, null, 'group');
    expect(nodesFedBy(group, [group])).toBeNull();
  });
});
