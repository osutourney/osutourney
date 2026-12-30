import type { Database, DbPair } from '@osutourney/database';
import { players, screenings } from '@osutourney/database/roster';
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { ScreeningStore, ScreeningTx } from '../stores.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

function screeningTx(tx: Tx): ScreeningTx {
  return {
    async releasePlayer(playerId) {
      await tx.update(players).set({ status: 'registered', updatedAt: new Date() })
        .where(and(eq(players.id, playerId), inArray(players.status, ['accepted', 'rejected'])));
    },
    async update(id, values) {
      const [updated] = await tx.update(screenings).set(values).where(eq(screenings.id, id)).returning();
      return updated;
    },
    async addPending(editionId, playerId) {
      await tx.insert(screenings).values({ edition_id: editionId, player_id: playerId, status: 'pending', result: {} })
        .onConflictDoNothing();
    },
    async acceptRegistered(playerId) {
      const [player] = await tx.update(players).set({ status: 'accepted', updatedAt: new Date() })
        .where(and(eq(players.id, playerId), eq(players.status, 'registered'))).returning({ id: players.id });
      return Boolean(player);
    },
    async approvePending(editionId, playerId, result) {
      const [screening] = await tx.update(screenings)
        .set({ status: 'approved', result, reviewedAt: new Date(), updatedAt: new Date() })
        .where(and(
          eq(screenings.edition_id, editionId), eq(screenings.player_id, playerId), eq(screenings.status, 'pending'),
        )).returning({ id: screenings.id });
      return Boolean(screening);
    },
  };
}

export function screeningStore(db: DbPair): ScreeningStore {
  return {
    async screening(id) {
      const [row] = await db.dbRead.select().from(screenings).where(eq(screenings.id, id)).limit(1);
      return row;
    },
    async ofPlayer(editionId, playerId) {
      const [row] = await db.dbRead.select().from(screenings)
        .where(and(eq(screenings.edition_id, editionId), eq(screenings.player_id, playerId))).limit(1);
      return row;
    },
    async ownedBy(editionId, userId) {
      const [row] = await db.dbRead.select({ screening: screenings }).from(screenings)
        .innerJoin(players, eq(players.id, screenings.player_id))
        .where(and(eq(screenings.edition_id, editionId), eq(players.user_id, userId)))
        .limit(1);
      return row?.screening;
    },
    list: (editionId) => db.dbRead.select().from(screenings).where(eq(screenings.edition_id, editionId))
      .orderBy(asc(screenings.createdAt)),
    appeals: (editionId) => db.dbRead.select().from(screenings)
      .where(and(eq(screenings.edition_id, editionId), isNotNull(screenings.appealStatus)))
      .orderBy(asc(screenings.updatedAt)),
    async insert(values) {
      const [created] = await db.dbWrite.insert(screenings).values(values).returning();
      return created;
    },
    async update(id, values) {
      const [updated] = await db.dbWrite.update(screenings).set(values).where(eq(screenings.id, id)).returning();
      return updated;
    },
    async changeAppeal(id, { patch, onlyPending, openAppeal, message }) {
      const [updated] = await db.dbWrite.update(screenings).set({
        ...patch,
        // Read by the write itself: staff may decide while the files upload.
        ...(openAppeal ? { appealStatus: sql`coalesce(${screenings.appealStatus}, 'pending')` } : {}),
        ...(message ? { appealMessages: sql`${screenings.appealMessages} || ${JSON.stringify([message])}::jsonb` } : {}),
        updatedAt: new Date(),
      }).where(and(eq(screenings.id, id), onlyPending ? eq(screenings.appealStatus, 'pending') : undefined))
        .returning();
      return updated;
    },
    transaction: (work) => db.dbWrite.transaction((tx) => work(screeningTx(tx))),
  };
}
