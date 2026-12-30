import type { DbPair } from '@osutourney/database';
import { comments, votes } from '@osutourney/database/community';
import { and, desc, eq, gt, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { CommentWrites, ThreadStore } from '../stores.js';

function commentWrites(db: Pick<DbPair['dbWrite'], 'insert' | 'update'>): CommentWrites {
  return {
    async insertComment(values) {
      const [created] = await db.insert(comments).values(values).returning({ id: comments.id });
      return created!;
    },
    async updateComment(id, changes) {
      await db.update(comments).set(changes).where(eq(comments.id, id));
    },
  };
}

export function threadStore(db: DbPair): ThreadStore {
  const newest = (where: SQL | undefined, limit: number) => db.dbRead.select().from(comments)
    .where(where)
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(limit);
  const rated = (type: string, keys: string[]) => and(
    eq(comments.subjectType, type), inArray(comments.subjectKey, keys),
    isNotNull(comments.rating), isNull(comments.deletedAt),
  );
  return {
    ...commentWrites(db.dbWrite),
    latestOfSubject: (subject, limit) =>
      newest(and(eq(comments.subjectType, subject.type), eq(comments.subjectKey, subject.key)), limit),
    commentsById: (ids, limit) => newest(inArray(comments.id, ids), limit),
    async comment(id) {
      const [row] = await db.dbWrite.select().from(comments).where(eq(comments.id, id)).limit(1);
      return row;
    },
    withReviewLock: (subject, userId, work) => db.dbWrite.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`review:${subject.type}:${subject.key}`}), ${userId}::int)`);
      const [review] = await tx.select({ id: comments.id }).from(comments).where(and(
        eq(comments.subjectType, subject.type), eq(comments.subjectKey, subject.key),
        eq(comments.author_id, userId), isNull(comments.deletedAt), sql`${comments.rating} is not null`,
      )).limit(1);
      return work(commentWrites(tx), review?.id ?? null);
    }),
    ratingsOf: (type, keys) => db.dbRead.select({
      key: comments.subjectKey,
      average: sql<number>`round(avg(${comments.rating}), 2)`.mapWith(Number),
      count: sql<number>`count(*)`.mapWith(Number),
    }).from(comments).where(rated(type, keys)).groupBy(comments.subjectKey),
    starsOf: (type, keys) => db.dbRead.select({
      key: comments.subjectKey, userId: comments.author_id, stars: comments.rating,
    }).from(comments).where(rated(type, keys)),
    async writtenLastMinute(userId) {
      const [recent] = await db.dbRead.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(comments)
        .where(and(eq(comments.author_id, userId), gt(comments.createdAt, sql`now() - interval '1 minute'`)));
      return recent?.count ?? 0;
    },
    voteCounts: (type, keys, userId) => db.dbRead.select({
      key: votes.subjectKey,
      up: sql<number>`count(*) filter (where ${votes.value} > 0)`.mapWith(Number),
      down: sql<number>`count(*) filter (where ${votes.value} < 0)`.mapWith(Number),
      mine: sql<number>`coalesce(sum(${votes.value}) filter (where ${votes.user_id} = ${userId ?? 0}), 0)`.mapWith(Number),
    }).from(votes)
      .where(and(eq(votes.subjectType, type), inArray(votes.subjectKey, keys)))
      .groupBy(votes.subjectKey),
    async removeVote(type, key, userId) {
      await db.dbWrite.delete(votes)
        .where(and(eq(votes.subjectType, type), eq(votes.subjectKey, key), eq(votes.user_id, userId)));
    },
    async saveVote(type, key, userId, value) {
      await db.dbWrite.insert(votes).values({ subjectType: type, subjectKey: key, user_id: userId, value })
        .onConflictDoUpdate({
          target: [votes.subjectType, votes.subjectKey, votes.user_id],
          set: { value, updatedAt: new Date() },
        });
    },
  };
}
