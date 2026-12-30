import type { Database } from '@osutourney/database';
import { domainEvents } from '@osutourney/database/audit';
import { and, desc, eq } from 'drizzle-orm';

/** Version of the last event of an aggregate; 0 when it has none. */
export async function latestDomainEventVersion(
  db: Pick<Database, 'select'>, aggregateId: string, aggregateType?: string,
): Promise<number> {
  const [last] = await db.select({ version: domainEvents.version }).from(domainEvents)
    .where(and(
      eq(domainEvents.aggregateId, aggregateId),
      aggregateType ? eq(domainEvents.aggregateType, aggregateType) : undefined,
    ))
    .orderBy(desc(domainEvents.version)).limit(1);
  return last?.version ?? 0;
}
