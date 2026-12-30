import type { DbPair } from '@osutourney/database';
import { editionSurveys, follows, surveyInvites } from '@osutourney/database/community';
import { and, eq, inArray, or } from 'drizzle-orm';
import type { SurveyStore } from '../stores.js';

export function surveyStore(db: DbPair): SurveyStore {
  return {
    async surveyedAmong(editionIds) {
      const rows = await db.dbWrite.select({ id: editionSurveys.edition_id }).from(editionSurveys)
        .where(inArray(editionSurveys.edition_id, editionIds));
      return rows.map((row) => row.id);
    },
    async claimEdition(editionId) {
      const [claimed] = await db.dbWrite.insert(editionSurveys).values({ edition_id: editionId })
        .onConflictDoNothing().returning({ id: editionSurveys.id });
      return Boolean(claimed);
    },
    async followersOf(targets) {
      const rows = await db.dbRead.select({ id: follows.user_id }).from(follows).where(or(...targets.map(
        ({ type, ids }) => and(eq(follows.targetType, type), inArray(follows.target_id, ids)),
      )));
      return rows.map((row) => row.id);
    },
    async claimInvite(editionId, userId) {
      const [invite] = await db.dbWrite.insert(surveyInvites).values({ edition_id: editionId, user_id: userId })
        .onConflictDoNothing().returning({ id: surveyInvites.id });
      return Boolean(invite);
    },
  };
}
