import { describe, expect, it } from 'vitest';
import {
  slotLeaderboards,
  sortedSlots,
  summarizePlayers,
  summarizeTeamSlots,
  type PlayerMapScore,
} from './score-stats.js';

describe('sortedSlots', () => {
  it('orders numerically within a mod group', () => {
    expect(sortedSlots(['NM10', 'NM2', 'HD1', 'NM2'])).toEqual(['HD1', 'NM2', 'NM10']);
  });
});

describe('summarizeTeamSlots', () => {
  it('returns best and average per team and slot', () => {
    const [team] = summarizeTeamSlots([
      { team_id: 1, slot: 'NM1', score: 1000 },
      { team_id: 1, slot: 'NM1', score: 2000 },
      { team_id: 1, slot: 'HD1', score: 500 },
    ]);
    expect(team?.slots.NM1).toEqual({ best: 2000, average: 1500, plays: 2 });
    expect(team?.slots.HD1).toEqual({ best: 500, average: 500, plays: 1 });
  });

  it('returns nothing without scores', () => {
    expect(summarizeTeamSlots([])).toEqual([]);
  });
});

const plays: PlayerMapScore[] = [
  { player_id: 7, team_id: 1, slot: 'NM1', score: 900, accuracy: 98 },
  { player_id: 7, team_id: 1, slot: 'NM2', score: 700, accuracy: null },
  { player_id: 8, team_id: 2, slot: 'NM1', score: 950, accuracy: 96 },
];

describe('summarizePlayers', () => {
  it('computes plays, best, average and ignores missing accuracy', () => {
    const rows = summarizePlayers(plays);
    expect(rows[0]).toMatchObject({ player_id: 8, plays: 1, best: 950, average: 950, accuracy: 96 });
    expect(rows[1]).toMatchObject({ player_id: 7, plays: 2, best: 900, average: 800, accuracy: 98 });
  });
});

describe('slotLeaderboards', () => {
  it('ranks scores per slot and respects the limit', () => {
    const boards = slotLeaderboards(plays, 1);
    expect(boards.map((board) => board.slot)).toEqual(['NM1', 'NM2']);
    expect(boards[0]?.entries).toEqual([{ player_id: 8, team_id: 2, score: 950 }]);
  });
});
