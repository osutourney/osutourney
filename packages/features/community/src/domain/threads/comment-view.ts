import type { CommentView, VoteSummary } from '@osutourney/contracts/community';
import type { CommentRow } from '../../stores.js';

/** A deleted comment keeps its place and says nothing else. */
export function commentView(
  row: CommentRow,
  author: { id: number; username: string; avatarUrl: string | null },
  counts: VoteSummary,
): CommentView {
  const deleted = row.deletedAt != null;
  return {
    id: row.id,
    parent_id: row.parent_id,
    body: deleted ? null : row.body,
    rating: deleted ? null : row.rating,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    deleted,
    author: deleted ? null : author,
    votes: counts,
  };
}
