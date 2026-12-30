import type { Database } from '@osutourney/database';
import { auditLogs, domainEvents } from '@osutourney/database/audit';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import type { AuditLogFilter, AuditStore } from '../stores.js';
import { insertDomainEvent } from './outbox.js';

/** `auditEditionId` in SQL: entries written before the edition was always in `metadata`. */
const editionOfLog = sql`coalesce(
  ${auditLogs.metadata}->>'edition_id',
  ${auditLogs.after}->>'edition_id',
  ${auditLogs.before}->>'edition_id',
  case when ${auditLogs.entityType} = 'edition' then ${auditLogs.entityId} end
)`;

const ofEdition = (editionId: number) => sql`${editionOfLog} = ${String(editionId)}`;

function matching(filter: AuditLogFilter) {
  const filters = [ofEdition(filter.editionId)];
  if (filter.text) {
    const pattern = `%${filter.text}%`;
    filters.push(or(
      ilike(auditLogs.action, pattern),
      ilike(auditLogs.entityType, pattern),
      filter.actorIds?.length ? inArray(auditLogs.actor_id, filter.actorIds) : undefined,
    )!);
  }
  if (filter.action) filters.push(eq(auditLogs.action, filter.action));
  if (filter.resource) filters.push(eq(auditLogs.entityType, filter.resource));
  if (filter.from) filters.push(sql`${auditLogs.createdAt} >= ${filter.from}::date`);
  if (filter.to) filters.push(sql`${auditLogs.createdAt} < (${filter.to}::date + interval '1 day')`);
  return filters.length === 1 ? filters[0]! : and(...filters);
}

/** Pass the caller's transaction to write inside it. */
export function createAuditStore(db: Database): AuditStore {
  return {
    appendLog: (entry) => db.insert(auditLogs).values(entry),
    insertEvent: (event, metadata) => insertDomainEvent(db, event, metadata),
    async countLogs(filter) {
      const [row] = await db.select({ count: sql<number>`count(*)` }).from(auditLogs).where(matching(filter));
      return Number(row?.count ?? 0);
    },
    listLogs: (filter, { limit, offset }) => db.select().from(auditLogs)
      .where(matching(filter))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit)
      .offset(offset),
    logFacets: (editionId) => db.selectDistinct({ action: auditLogs.action, resource: auditLogs.entityType })
      .from(auditLogs)
      .where(ofEdition(editionId)),
    async findLog(editionId, logId) {
      const [row] = await db.select().from(auditLogs)
        .where(and(eq(auditLogs.id, logId), ofEdition(editionId)))
        .limit(1);
      return row;
    },
    listLogsOfEditions: (editionIds, limit) => db.select({ log: auditLogs, edition: sql<string>`${editionOfLog}` })
      .from(auditLogs)
      .where(inArray(editionOfLog, editionIds))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit),
    listEvents: (editionId) => db.select().from(domainEvents)
      .where(sql`${domainEvents.metadata}->>'edition_id' = ${String(editionId)}`)
      .orderBy(desc(domainEvents.occurredAt)),
  };
}
