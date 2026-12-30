import { isUniqueViolation, type Database } from '@osutourney/database';
import { domainEvents } from '@osutourney/database/audit';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

const VERSION_ATTEMPTS = 3;

/** Two writers can pick the same next version: the one that loses asks again. */
export async function insertDomainEvent(
  dbWrite: Database,
  input: { aggregateType: string; aggregateId: string; type: string; version?: number; payload: unknown },
  metadata: Record<string, unknown>,
): Promise<void> {
  const nextVersion = sql<number>`(select coalesce(max(${domainEvents.version}), 0) + 1 from ${domainEvents} where ${domainEvents.aggregateType} = ${input.aggregateType} and ${domainEvents.aggregateId} = ${input.aggregateId})`;
  for (let attempt = 1; ; attempt += 1) {
    try {
      await dbWrite.insert(domainEvents).values({ ...input, version: input.version ?? nextVersion, metadata });
      return;
    } catch (error) {
      if (input.version !== undefined || attempt >= VERSION_ATTEMPTS || !isUniqueViolation(error)) throw error;
    }
  }
}

/**
 * Hands the pending events of these types to `publish`, oldest first, and marks them published.
 * If publishing fails they all stay pending, so `publish` must ignore one it already took.
 * Several processes may run it at once: each takes different rows.
 */
export async function relayOutbox(
  dbWrite: Database,
  types: readonly string[],
  publish: (event: { id: number; type: string; payload: unknown }) => Promise<unknown>,
  limit = 50,
): Promise<number> {
  return dbWrite.transaction(async (tx) => {
    const rows = await tx.select({ id: domainEvents.id, type: domainEvents.type, payload: domainEvents.payload })
      .from(domainEvents)
      .where(and(isNull(domainEvents.publishedAt), inArray(domainEvents.type, [...types])))
      .orderBy(asc(domainEvents.id))
      .limit(limit)
      .for('update', { skipLocked: true });
    for (const row of rows) await publish(row);
    if (rows.length) {
      await tx.update(domainEvents).set({ publishedAt: new Date() })
        .where(inArray(domainEvents.id, rows.map((row) => row.id)));
    }
    return rows.length;
  });
}
