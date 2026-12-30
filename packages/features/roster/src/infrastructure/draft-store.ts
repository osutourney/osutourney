import { isUniqueViolation, type Database, type DbPair } from '@osutourney/database';
import { players, teamDraftPicks, teamDrafts, teams } from '@osutourney/database/roster';
import { and, asc, desc, eq, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import type { DraftReader, DraftStore, DraftTx } from '../stores.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

function reader(db: Database | Tx, fresh: boolean): DraftReader {
  return {
    fresh,
    async draft(editionId, id, lock = false) {
      const query = db.select().from(teamDrafts)
        .where(and(eq(teamDrafts.id, id), eq(teamDrafts.edition_id, editionId))).limit(1);
      const [draft] = await (lock ? query.for('update') : query);
      return draft;
    },
    picks: (draftId) => db.select({
      number: teamDraftPicks.number, seat: teamDraftPicks.seat,
      player_id: teamDraftPicks.player_id, auto: teamDraftPicks.auto,
    }).from(teamDraftPicks).where(eq(teamDraftPicks.draft_id, draftId)).orderBy(asc(teamDraftPicks.number)),
    candidates(draft, involved) {
      const free = and(
        eq(players.status, 'accepted'),
        isNull(players.team_id),
        draft.division_id == null
          ? undefined
          : or(isNull(players.division_id), eq(players.division_id, draft.division_id)),
      );
      return db.select({
        id: players.id, user_id: players.user_id,
        country: players.country, rank: players.rank, bws: players.bws, rating: players.rating, tier: players.tier,
        team_id: players.team_id, status: players.status,
      })
        .from(players)
        .where(and(
          eq(players.edition_id, draft.edition_id),
          involved.length ? or(free, inArray(players.id, involved)) : free,
        ));
    },
  };
}

function draftTx(tx: Tx): DraftTx {
  return {
    ...reader(tx, true),
    async save(id, patch) {
      const [updated] = await tx.update(teamDrafts).set(patch).where(eq(teamDrafts.id, id)).returning();
      return updated;
    },
    async addPick(pick) {
      await tx.insert(teamDraftPicks).values(pick);
    },
    async removePicks(draftId, numbers) {
      await tx.delete(teamDraftPicks)
        .where(and(eq(teamDraftPicks.draft_id, draftId), inArray(teamDraftPicks.number, numbers)));
    },
    async insertTeam(values) {
      const [team] = await tx.insert(teams).values(values).returning();
      return team;
    },
    async joinFreePlayers(playerIds, values) {
      const joined = await tx.update(players).set(values)
        .where(and(inArray(players.id, playerIds), isNull(players.team_id))).returning({ id: players.id });
      return joined.map((player) => player.id);
    },
  };
}

export function draftStore(db: DbPair): DraftStore {
  return {
    replica: reader(db.dbRead, false),
    primary: reader(db.dbWrite, true),
    list: (editionId, includeSetup) => db.dbRead.select({
      id: teamDrafts.id, name: teamDrafts.name, status: teamDrafts.status, division_id: teamDrafts.division_id,
    })
      .from(teamDrafts)
      .where(and(eq(teamDrafts.edition_id, editionId), includeSetup ? undefined : ne(teamDrafts.status, 'setup')))
      .orderBy(desc(teamDrafts.id)),
    async insert(values) {
      const [created] = await db.dbWrite.insert(teamDrafts).values(values).returning();
      return created;
    },
    async updateSetup(editionId, id, values) {
      const [updated] = await db.dbWrite.update(teamDrafts).set(values)
        .where(and(eq(teamDrafts.id, id), eq(teamDrafts.edition_id, editionId), eq(teamDrafts.status, 'setup')))
        .returning();
      return updated;
    },
    async removeUnfinished(editionId, id) {
      const [removed] = await db.dbWrite.delete(teamDrafts)
        .where(and(eq(teamDrafts.id, id), eq(teamDrafts.edition_id, editionId), ne(teamDrafts.status, 'completed')))
        .returning();
      return removed;
    },
    async editionOf(id) {
      const [draft] = await db.dbRead.select({ edition_id: teamDrafts.edition_id })
        .from(teamDrafts).where(eq(teamDrafts.id, id)).limit(1);
      return draft?.edition_id;
    },
    async overdue(now) {
      const rows = await db.dbRead.select({ id: teamDrafts.id }).from(teamDrafts)
        .where(and(eq(teamDrafts.status, 'live'), lte(teamDrafts.turnEndsAt, now)));
      return rows.map((row) => row.id);
    },
    isDuplicate: isUniqueViolation,
    transaction: (work) => db.dbWrite.transaction((tx) => work(draftTx(tx))),
  };
}
