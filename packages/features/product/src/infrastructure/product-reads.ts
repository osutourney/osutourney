import type { Database } from '@osutourney/database';
import { scheduleRequests, userAvailabilities } from '@osutourney/database/product';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';

/** Availability for the edition or the general one. */
export async function hasAvailability(db: Database, userId: number, editionId: number): Promise<boolean> {
  const rows = await db.select({ id: userAvailabilities.id }).from(userAvailabilities).where(and(
    eq(userAvailabilities.user_id, userId),
    or(isNull(userAvailabilities.edition_id), eq(userAvailabilities.edition_id, editionId)),
  )).limit(1);
  return rows.length > 0;
}

export function listOpenTimeProposals(db: Database, editionId: number) {
  return db.select({
    requested_by: scheduleRequests.requested_by, status: scheduleRequests.status, payload: scheduleRequests.payload,
  }).from(scheduleRequests)
    .where(and(
      eq(scheduleRequests.edition_id, editionId),
      eq(scheduleRequests.type, 'bracket_propose_time'),
      inArray(scheduleRequests.status, ['pending', 'peer_accepted']),
    ));
}

export function listUserAvailabilities(db: Database, editionId: number, userIds: number[]) {
  if (!userIds.length) return Promise.resolve([]);
  return db.select().from(userAvailabilities).where(and(
    eq(userAvailabilities.edition_id, editionId), inArray(userAvailabilities.user_id, userIds),
  ));
}

export async function readScheduleRequest(db: Database, requestId: number) {
  const [row] = await db.select().from(scheduleRequests).where(eq(scheduleRequests.id, requestId)).limit(1);
  return row;
}
