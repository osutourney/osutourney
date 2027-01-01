import { z } from 'zod';

/** Anything with a thread or votes: its type and the key that names it. */
export const communitySubjectSchema = z.object({
  type: z.string().regex(/^[a-z_]{1,32}$/),
  key: z.string().regex(/^[A-Za-z0-9:_-]{1,96}$/),
});
export type CommunitySubject = z.infer<typeof communitySubjectSchema>;

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  parent_id: z.number().int().positive().optional(),
  /** Stars, only on subjects that are reviews. */
  rating: z.number().int().min(1).max(5).optional(),
});
export type CreateCommentDto = z.infer<typeof createCommentSchema>;

export const updateCommentSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  rating: z.number().int().min(1).max(5).optional(),
});
export type UpdateCommentDto = z.infer<typeof updateCommentSchema>;

/** `0` takes the vote back. */
export const castVoteSchema = z.object({ value: z.union([z.literal(-1), z.literal(0), z.literal(1)]) });
export type CastVoteDto = z.infer<typeof castVoteSchema>;

export type VoteSummary = {
  up: number;
  down: number;
  total: number;
  /** Share of votes in favour, 0–100; `null` without votes. */
  approval: number | null;
  mine: -1 | 0 | 1;
};

export type CommentView = {
  id: number;
  parent_id: number | null;
  /** `null` once deleted. */
  body: string | null;
  rating: number | null;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  author: { id: number; username: string; avatarUrl: string | null } | null;
  votes: VoteSummary;
};

export type ThreadView = {
  comments: CommentView[];
  /** Average of the stars of the reviews. */
  rating: { average: number | null; count: number };
  can: { write: boolean };
  /** Votes on the subject itself, apart from those of its comments. */
  votes: VoteSummary;
  /** Comments of this subject carry stars. */
  reviews: boolean;
};

export type Rating = { average: number | null; count: number };

/** One person's stars on a subject. */
export type Reviewer = { userId: number; username: string; stars: number };
/** A map's average and who gave what, for the staff of its pool. */
export type MapRating = Rating & { reviewers: Reviewer[] };

/** Where a tournament takes feedback, with the stars each place has. */
export type CommunityOverview = {
  /** Mean of the averages of its reviewed editions. */
  rating: Rating;
  editions: Array<{ id: number; name: string; status: string; rating: Rating }>;
  mappools: Array<{ id: number; name: string; edition_id: number; rating: Rating }>;
};

/** `player` is followed by user id, across editions. */
export const followTargetSchema = z.object({
  type: z.enum(['team', 'player', 'match', 'event']),
  id: z.coerce.number().int().positive(),
});
export type FollowTarget = z.infer<typeof followTargetSchema>;
