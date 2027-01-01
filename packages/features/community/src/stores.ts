/**
 * What community needs from its own tables. The rules depend on this; `infrastructure/` answers it.
 */
import type { CommunitySubject, FollowTarget } from '@osutourney/contracts/community';
import type { comments, editionEvents, followStates, follows, staffShifts } from '@osutourney/database/community';

export type CommentRow = typeof comments.$inferSelect;
export type NewComment = typeof comments.$inferInsert;
export type FollowRow = typeof follows.$inferSelect;
export type FollowStateRow = typeof followStates.$inferSelect;
export type FollowStateValues = Partial<Pick<FollowStateRow, 'scheduledAt' | 'remindedFor' | 'resultSent' | 'updatedAt'>>;

export type CommentWrites = {
  insertComment(values: NewComment): Promise<{ id: number }>;
  updateComment(id: number, changes: Partial<NewComment>): Promise<void>;
};

export type ThreadStore = CommentWrites & {
  /** Newest first. */
  latestOfSubject(subject: CommunitySubject, limit: number): Promise<CommentRow[]>;
  /** Newest first. */
  commentsById(ids: number[], limit: number): Promise<CommentRow[]>;
  comment(id: number): Promise<CommentRow | undefined>;
  /**
   * Runs `work` in one transaction with the id of the user's rated review of the subject, if any;
   * one writer at a time.
   */
  withReviewLock<T>(
    subject: CommunitySubject, userId: number, work: (tx: CommentWrites, reviewed: number | null) => Promise<T>,
  ): Promise<T>;
  /** Average stars and how many, for the subjects that have any. */
  ratingsOf(type: string, keys: string[]): Promise<Array<{ key: string; average: number; count: number }>>;
  starsOf(type: string, keys: string[]): Promise<Array<{ key: string; userId: number; stars: number | null }>>;
  /** Comments the user wrote in the last minute. */
  writtenLastMinute(userId: number): Promise<number>;
  /** `mine` is the sum of the votes of `userId`. */
  voteCounts(
    type: string, keys: string[], userId: number | null,
  ): Promise<Array<{ key: string; up: number; down: number; mine: number }>>;
  removeVote(type: string, key: string, userId: number): Promise<void>;
  saveVote(type: string, key: string, userId: number, value: -1 | 1): Promise<void>;
};

export type SurveyStore = {
  surveyedAmong(editionIds: number[]): Promise<number[]>;
  /** `false` when the edition was already claimed. */
  claimEdition(editionId: number): Promise<boolean>;
  /** Users following any of these targets; `targets` is not empty and no `ids` are. */
  followersOf(targets: Array<{ type: FollowTarget['type']; ids: number[] }>): Promise<number[]>;
  /** `false` when the user was already invited. */
  claimInvite(editionId: number, userId: number): Promise<boolean>;
};

export type FollowStore = {
  /** In the order they were followed. */
  targetsOf(userId: number): Promise<FollowTarget[]>;
  /** `false` when already followed. */
  addFollow(userId: number, target: FollowTarget): Promise<boolean>;
  removeFollow(userId: number, target: FollowTarget): Promise<void>;
  allFollows(): Promise<FollowRow[]>;
  allStates(): Promise<FollowStateRow[]>;
  /** Writes what the user now knows about an item, new or not. */
  saveState(userId: number, itemKey: string, values: FollowStateValues): Promise<void>;
  deleteState(id: number): Promise<void>;
};

export type ShiftRow = typeof staffShifts.$inferSelect;
export type ShiftKey = { lobby_id: number; user_id: number; role: string };
export type ShiftValues = Partial<Pick<ShiftRow, 'scheduledAt' | 'state' | 'remindedFor'>>;

export type ShiftStore = {
  allShifts(): Promise<ShiftRow[]>;
  shift(id: number): Promise<ShiftRow | undefined>;
  saveShift(key: ShiftKey, values: ShiftValues): Promise<void>;
  deleteShift(id: number): Promise<void>;
  /** Marks a place that was given up as `covered`; `undefined` when someone else got it first. */
  claimShift(id: number): Promise<ShiftRow | undefined>;
};

export type EventRow = typeof editionEvents.$inferSelect;
export type NewEvent = typeof editionEvents.$inferInsert;

export type EventStore = {
  get(id: number): Promise<EventRow | undefined>;
  /** In the order they happen. */
  ofEdition(editionId: number): Promise<EventRow[]>;
  byIds(ids: number[]): Promise<EventRow[]>;
  startingSince(since: Date): Promise<EventRow[]>;
  /** Published ones, and hidden ones Discord still shows. */
  forCalendar(since: Date): Promise<EventRow[]>;
  create(values: NewEvent): Promise<EventRow>;
  update(id: number, values: Partial<NewEvent>): Promise<EventRow | undefined>;
  remove(id: number): Promise<void>;
};

export type CommunityStore = { threads: ThreadStore; surveys: SurveyStore; follows: FollowStore; shifts: ShiftStore; events: EventStore };
