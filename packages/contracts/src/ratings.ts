import { z } from 'zod';

export const leaderboardQuerySchema = z.object({
  period: z.enum(['year', 'all']).default('year'),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;

export const tournamentVerifiedSchema = z.object({ verified: z.boolean() });

const rankedPlayerSchema = z.object({
  userId: z.number(),
  osuId: z.string().nullable(),
  username: z.string(),
  avatarUrl: z.string().nullable(),
  countryCode: z.string().nullable(),
});

const standingSchema = z.object({
  rating: z.number(),
  matches: z.number(),
  wins: z.number(),
  /** Position in the leaderboard of that period. */
  rank: z.number(),
});

export const leaderboardSchema = z.object({
  period: z.enum(['year', 'all']),
  year: z.number(),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
  items: z.array(rankedPlayerSchema.merge(standingSchema)),
});
export type Leaderboard = z.infer<typeof leaderboardSchema>;

export const playerProfileSchema = z.object({
  player: rankedPlayerSchema,
  year: z.number(),
  ratings: z.object({ year: standingSchema.nullable(), all: standingSchema.nullable() }),
  stats: z.object({
    editions: z.number(),
    maps: z.number(),
    averageScore: z.number(),
    /** Percent, or null when no score carries it. */
    averageAccuracy: z.number().nullable(),
  }),
  editions: z.array(z.object({
    tournamentId: z.number(),
    tournamentName: z.string(),
    editionId: z.number(),
    editionName: z.string(),
    teamId: z.number().nullable(),
    teamName: z.string().nullable(),
  })),
  recent: z.array(z.object({
    matchId: z.number(),
    tournamentId: z.number(),
    editionId: z.number(),
    tournamentName: z.string(),
    matchup: z.string(),
    won: z.boolean(),
    delta: z.number(),
    rating: z.number(),
    weight: z.number(),
    playedAt: z.string().nullable(),
  })),
});
export type PlayerProfile = z.infer<typeof playerProfileSchema>;
