/**
 * Threads and votes about anything. It knows nothing about what a subject is: each type brings the
 * rule of who reads and writes it, so a new use adds a rule and no table. Nobody hides what another
 * wrote; only its author deletes a comment.
 */
import type { CommunitySources } from './sources.js';
import type {
  CommentView,
  CommunitySubject,
  CreateCommentDto,
  Rating,
  Reviewer,
  ThreadView,
  UpdateCommentDto,
  VoteSummary,
} from '@osutourney/contracts/community';
import { comments, votes, type DbPair } from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { and, eq, gt, inArray, isNotNull, isNull, sql, desc, type SQL } from 'drizzle-orm';

export type SubjectAccess = { read: boolean; write: boolean };

export type SubjectPolicy = {
  /** `userId` is null for visitors. */
  access(key: string, userId: number | null): Promise<SubjectAccess>;
  /** Comments carry stars, and each user has one rated review. */
  reviews?: boolean;
};

/** Votes on a comment are stored as votes on this subject type. */
const COMMENT_SUBJECT = 'comment';
const MAX_THREAD = 500;
const MAX_PER_MINUTE = 10;

type CommentRow = typeof comments.$inferSelect;

export class CommunityService {
  constructor(
    private readonly db: DbPair,
    private readonly policies: Record<string, SubjectPolicy>,
    private readonly sources: Pick<CommunitySources, 'people'>,
  ) {}

  async thread(subject: CommunitySubject, userId: number | null): Promise<ThreadView> {
    const access = await this.require(subject, userId, 'read');
    const rows = await this.latestComments(subject);
    const summaries = await this.summaries(COMMENT_SUBJECT, rows.map((row) => String(row.comment.id)), userId);
    const rated = rows.flatMap(({ comment }) =>
      comment.rating != null && !comment.deletedAt ? [comment.rating] : []);
    const own = await this.summaries(subject.type, [subject.key], userId);
    return {
      votes: own.get(subject.key)!,
      comments: rows.map(({ comment, username, avatarUrl }) => view(
        comment, { id: comment.author_id, username, avatarUrl }, summaries.get(String(comment.id))!,
      )),
      rating: {
        average: rated.length ? Math.round(rated.reduce((sum, value) => sum + value, 0) / rated.length * 100) / 100 : null,
        count: rated.length,
      },
      can: { write: access.write },
      reviews: this.policies[subject.type]!.reviews === true,
    };
  }

  /** The newest comments, oldest first, plus the older ones they answer. */
  private async latestComments(subject: CommunitySubject) {
    const read = async (where: SQL | undefined) => {
      const found = await this.db.dbRead.select().from(comments)
        .where(where)
        .orderBy(desc(comments.createdAt), desc(comments.id))
        .limit(MAX_THREAD);
      const authors = await this.authors(found.map((comment) => comment.author_id));
      return found.flatMap((comment) => {
        const author = authors.get(comment.author_id);
        return author ? [{ comment, username: author.username, avatarUrl: author.avatarUrl }] : [];
      });
    };
    const rows = await read(and(eq(comments.subjectType, subject.type), eq(comments.subjectKey, subject.key)));
    if (rows.length < MAX_THREAD) return rows.reverse();
    const known = new Set(rows.map((row) => row.comment.id));
    let missing = rows;
    while (missing.length) {
      const parents = [...new Set(missing.flatMap(({ comment }) =>
        comment.parent_id != null && !known.has(comment.parent_id) ? [comment.parent_id] : []))];
      if (!parents.length) break;
      missing = await read(inArray(comments.id, parents));
      for (const row of missing) known.add(row.comment.id);
      rows.push(...missing);
    }
    return rows.sort((a, b) => +a.comment.createdAt - +b.comment.createdAt || a.comment.id - b.comment.id);
  }

  async addComment(subject: CommunitySubject, userId: number, input: CreateCommentDto): Promise<{ id: number }> {
    await this.require(subject, userId, 'write');
    const reviews = this.policies[subject.type]!.reviews === true;
    if (input.rating != null && (!reviews || input.parent_id != null)) {
      throw DomainError.invalid('Only a review takes a rating');
    }
    const values = {
      subjectType: subject.type, subjectKey: subject.key, author_id: userId,
      parent_id: input.parent_id ?? null, body: input.body, rating: input.rating ?? null,
    };
    await this.assertNotFlooding(userId);
    if (input.parent_id != null) {
      const parent = await this.comment(input.parent_id);
      if (parent.subjectType !== subject.type || parent.subjectKey !== subject.key || parent.deletedAt) {
        throw DomainError.invalid('That comment cannot be answered');
      }
    }
    if (input.rating == null) return this.insert(this.db.dbWrite, values);
    // One rating per user: with a review already there, this one is written without stars, so
    // nothing they wrote before is replaced. Editing the review is how the stars change.
    return this.withReviewLock(subject, userId, async (tx, reviewed) =>
      this.insert(tx, reviewed == null ? values : { ...values, rating: null }));
  }

  async updateComment(id: number, userId: number, input: UpdateCommentDto) {
    const current = await this.comment(id);
    await this.require(subjectOf(current), userId, 'write');
    if (current.author_id !== userId) throw DomainError.forbidden('Only its author can edit a comment');
    if (current.deletedAt) throw DomainError.conflict('The comment was deleted');
    const changes = { body: input.body, editedAt: new Date(), updatedAt: new Date() };
    if (input.rating == null) {
      await this.db.dbWrite.update(comments).set(changes).where(eq(comments.id, id));
      return { id };
    }
    const subject = subjectOf(current);
    if (!this.policies[subject.type]!.reviews || current.parent_id != null) {
      throw DomainError.invalid('Only a review takes a rating');
    }
    await this.withReviewLock(subject, userId, async (tx, reviewed) => {
      if (reviewed != null && reviewed !== id) throw DomainError.conflict('You already reviewed this');
      await tx.update(comments).set({ ...changes, rating: input.rating }).where(eq(comments.id, id));
    });
    return { id };
  }

  /** Runs with the id of the user's review of the subject, if any; one writer at a time. */
  private withReviewLock<T>(
    subject: CommunitySubject,
    userId: number,
    work: (tx: Pick<DbPair['dbWrite'], 'insert' | 'update'>, reviewed: number | null) => Promise<T>,
  ): Promise<T> {
    return this.db.dbWrite.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`review:${subject.type}:${subject.key}`}), ${userId}::int)`);
      const [review] = await tx.select({ id: comments.id }).from(comments).where(and(
        eq(comments.subjectType, subject.type), eq(comments.subjectKey, subject.key),
        eq(comments.author_id, userId), isNull(comments.deletedAt), sql`${comments.rating} is not null`,
      )).limit(1);
      return work(tx, review?.id ?? null);
    });
  }

  /** Kept as an empty row: its answers still need it. Only its author may. */
  async deleteComment(id: number, userId: number) {
    const current = await this.comment(id);
    await this.require(subjectOf(current), userId, 'read');
    if (current.author_id !== userId) throw DomainError.forbidden('Only its author can delete a comment');
    await this.db.dbWrite.update(comments)
      .set({ body: '', rating: null, deletedAt: new Date(), updatedAt: new Date() }).where(eq(comments.id, id));
    return { id };
  }

  async castVote(subject: CommunitySubject, userId: number, value: -1 | 0 | 1): Promise<VoteSummary> {
    await this.require(subject, userId, 'write');
    return this.storeVote(subject.type, subject.key, userId, value);
  }

  async castCommentVote(id: number, userId: number, value: -1 | 0 | 1): Promise<VoteSummary> {
    const current = await this.comment(id);
    await this.require(subjectOf(current), userId, 'write');
    if (current.deletedAt) throw DomainError.conflict('The comment is no longer there');
    return this.storeVote(COMMENT_SUBJECT, String(id), userId, value);
  }

  /** Average stars of the reviews of many subjects of one type. */
  async ratings(type: string, keys: string[]): Promise<Map<string, Rating>> {
    const result = new Map<string, Rating>(keys.map((key) => [key, { average: null, count: 0 }]));
    if (!keys.length) return result;
    const rows = await this.db.dbRead.select({
      key: comments.subjectKey,
      average: sql<number>`round(avg(${comments.rating}), 2)`.mapWith(Number),
      count: sql<number>`count(*)`.mapWith(Number),
    }).from(comments).where(and(
      eq(comments.subjectType, type), inArray(comments.subjectKey, keys),
      isNotNull(comments.rating), isNull(comments.deletedAt),
    )).groupBy(comments.subjectKey);
    for (const row of rows) result.set(row.key, { average: row.average, count: row.count });
    return result;
  }

  /** Who gave how many stars on many subjects of one type. The caller has already checked who is asking. */
  async reviewers(type: string, keys: string[]): Promise<Map<string, Reviewer[]>> {
    const result = new Map<string, Reviewer[]>(keys.map((key) => [key, []]));
    if (!keys.length) return result;
    const rows = await this.db.dbRead.select({
      key: comments.subjectKey, userId: comments.author_id, stars: comments.rating,
    }).from(comments).where(and(
      eq(comments.subjectType, type), inArray(comments.subjectKey, keys),
      isNotNull(comments.rating), isNull(comments.deletedAt),
    ));
    const authors = await this.authors(rows.map((row) => row.userId));
    const named = rows.flatMap(({ key, userId, stars }) => {
      const author = authors.get(userId);
      return author ? [{ key, userId, username: author.username, stars: stars! }] : [];
    });
    for (const { key, ...who } of named.sort((a, b) => a.username.localeCompare(b.username))) result.get(key)!.push(who);
    return result;
  }

  private async authors(ids: number[]) {
    const known = [...new Set(ids)];
    return new Map((known.length ? await this.sources.people(known) : []).map((person) => [person.id, person]));
  }

  private async assertNotFlooding(userId: number) {
    const [recent] = await this.db.dbRead.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(comments)
      .where(and(eq(comments.author_id, userId), gt(comments.createdAt, sql`now() - interval '1 minute'`)));
    if ((recent?.count ?? 0) >= MAX_PER_MINUTE) {
      throw DomainError.conflict('You are writing too fast; wait a minute', 'COMMENT_RATE');
    }
  }

  /** Vote counts of many subjects of one type. The caller has already checked who is asking. */
  async summaries(type: string, keys: string[], userId: number | null): Promise<Map<string, VoteSummary>> {
    const result = new Map(keys.map((key) => [key, summary(0, 0, 0)]));
    if (!keys.length) return result;
    const rows = await this.db.dbRead.select({
      key: votes.subjectKey,
      up: sql<number>`count(*) filter (where ${votes.value} > 0)`.mapWith(Number),
      down: sql<number>`count(*) filter (where ${votes.value} < 0)`.mapWith(Number),
      mine: sql<number>`coalesce(sum(${votes.value}) filter (where ${votes.user_id} = ${userId ?? 0}), 0)`.mapWith(Number),
    }).from(votes)
      .where(and(eq(votes.subjectType, type), inArray(votes.subjectKey, keys)))
      .groupBy(votes.subjectKey);
    for (const row of rows) result.set(row.key, summary(row.up, row.down, row.mine));
    return result;
  }

  private async storeVote(type: string, key: string, userId: number, value: -1 | 0 | 1) {
    const mine = and(eq(votes.subjectType, type), eq(votes.subjectKey, key), eq(votes.user_id, userId));
    if (value === 0) {
      await this.db.dbWrite.delete(votes).where(mine);
    } else {
      await this.db.dbWrite.insert(votes).values({ subjectType: type, subjectKey: key, user_id: userId, value })
        .onConflictDoUpdate({
          target: [votes.subjectType, votes.subjectKey, votes.user_id],
          set: { value, updatedAt: new Date() },
        });
    }
    return (await this.summaries(type, [key], userId)).get(key)!;
  }

  private async require(subject: CommunitySubject, userId: number | null, need: keyof SubjectAccess) {
    const policy = Object.hasOwn(this.policies, subject.type) ? this.policies[subject.type] : undefined;
    if (!policy) throw DomainError.notFound('Unknown subject');
    const access = await policy.access(subject.key, userId);
    if (!access[need]) throw DomainError.forbidden('You cannot do this here');
    return access;
  }

  private async comment(id: number): Promise<CommentRow> {
    const [row] = await this.db.dbWrite.select().from(comments).where(eq(comments.id, id)).limit(1);
    if (!row) throw DomainError.notFound('Comment not found');
    return row;
  }

  private async insert(db: Pick<DbPair['dbWrite'], 'insert'>, values: typeof comments.$inferInsert) {
    const [created] = await db.insert(comments).values(values).returning({ id: comments.id });
    return created!;
  }
}

function subjectOf(row: CommentRow): CommunitySubject {
  return { type: row.subjectType, key: row.subjectKey };
}

function summary(up: number, down: number, mine: number): VoteSummary {
  const total = up + down;
  return {
    up, down, total,
    approval: total ? Math.round(up / total * 100) : null,
    mine: mine > 0 ? 1 : mine < 0 ? -1 : 0,
  };
}

function view(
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
