import { describe, expect, it } from 'vitest';
import { decayedRating, rateMatches, tournamentWeight, type RatedMatch } from './engine.js';

const day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n));
const match = (patch: Partial<RatedMatch> = {}): RatedMatch => ({
  matchId: 1, playedAt: day(0), weight: 1,
  winners: [{ userId: 1, score: 900 }, { userId: 2, score: 300 }],
  losers: [{ userId: 3, score: 500 }, { userId: 4, score: 500 }],
  ...patch,
});
const rating = (result: ReturnType<typeof rateMatches>, userId: number) => result.standings.get(userId)!.rating;

describe('ratings', () => {
  it('moves winners up and losers down, more for who carried', () => {
    const result = rateMatches([match()]);
    expect(rating(result, 1)).toBe(1024);
    expect(rating(result, 2)).toBe(1008);
    expect(rating(result, 3)).toBe(984);
    expect(result.standings.get(1)).toMatchObject({ matches: 1, wins: 1 });
  });

  it('gives an underdog more, and does not depend on the order given', () => {
    const first = match();
    const upset = match({ matchId: 2, playedAt: day(1), winners: first.losers, losers: first.winners });
    const result = rateMatches([upset, first]);
    expect(result).toEqual(rateMatches([first, upset]));
    expect(rating(result, 3) - 984).toBeGreaterThan(16);
  });

  it('ignores a match with an empty side', () => {
    expect(rateMatches([match({ losers: [] })]).changes).toEqual([]);
  });

  it('weighs bigger, harder, verified tournaments more', () => {
    expect(tournamentWeight({ players: 0, teams: 0, averageStars: 0, verified: false })).toBe(0.6);
    expect(tournamentWeight({ players: 500, teams: 64, averageStars: 9, verified: true })).toBe(1.6);
  });

  it('fades gradually with the age of the result, gains and losses alike', () => {
    expect(decayedRating(1200, day(0), day(0))).toBe(1200);
    expect(decayedRating(1200, day(0), day(30))).toBeCloseTo(1188.9, 1);
    expect(decayedRating(1200, day(0), day(365))).toBe(1100);
    expect(decayedRating(800, day(0), day(730))).toBe(950);
  });

  it('counts each result by its own age', () => {
    const first = rateMatches([match()]);
    const gained = first.changes.find((change) => change.userId === 1)!.delta;
    const both = rateMatches([match(), match({ matchId: 2, playedAt: day(365) })]);
    const second = both.changes.find((change) => change.matchId === 2 && change.userId === 1)!.delta;
    expect(rating(both, 1)).toBeCloseTo(1000 + gained / 2 + second, 6);
  });
});
