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

  it('fades an idle rating above the start only', () => {
    expect(decayedRating(1200, day(0), day(80))).toBe(1200);
    expect(decayedRating(1200, day(0), day(90 + 365))).toBe(1000);
    expect(decayedRating(900, day(0), day(900))).toBe(900);
  });
});
