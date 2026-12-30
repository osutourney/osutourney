import { comments } from '@osutourney/database/community';

/** Where an image URL can be written. */
export const communityImageColumns = [
  [comments, [comments.body]],
] satisfies Array<[unknown, unknown[]]>;
