import { parseUserId } from '@osutourney/contracts/ids';
import { publishRealtimeFanout, realtimePayload, realtimeRoom } from '@osutourney/realtime';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import {
  auditLogs,
  domainEvents,
  isUniqueViolation,
  type Database,
} from '@osutourney/database';
import { auditActorId, auditEditionId } from './context.js';

export { runWithAuditContext, type AuditContext } from './context.js';

export type AuditInput = {
  actor_id?: string | number | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
};

export type AuditWriter = (input: AuditInput) => Promise<void>;
export type AuditRecorder = AuditWriter;

function withEdition(metadata: Record<string, unknown> | undefined, editionId: number | null): Record<string, unknown> {
  return editionId == null ? metadata ?? {} : { ...metadata, edition_id: editionId };
}

/**
 * Stores an entry as given, without edition context or realtime fan-out: for actors outside a
 * dashboard request (the Discord bot). Everything else uses `recordAudit`.
 */
export function appendAuditLog(db: Database, entry: typeof auditLogs.$inferInsert) {
  return db.insert(auditLogs).values(entry);
}

/** Stores an event inside the caller's transaction: no edition context or realtime fan-out. */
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

export function appendDomainEvent(db: Pick<Database, 'insert'>, event: typeof domainEvents.$inferInsert) {
  return db.insert(domainEvents).values(event);
}

export async function recordAudit(dbWrite: Database, input: AuditInput): Promise<void> {
  const actor = auditActorId(input.actor_id);
  const actorId = typeof actor === 'string' ? parseUserId(actor) : actor;
  const metadata = withEdition(input.metadata, auditEditionId(input));
  await dbWrite.insert(auditLogs).values({
    actor_id: actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    before: input.before,
    after: input.after,
    metadata,
  });
  await publishRealtimeFanout({
    // The entry's own metadata: the edition of the request must not replace the entity's room.
    room: realtimeRoom(input.metadata, input.after ?? input.before ?? {}, input.entityType, input.entityId),
    event: input.action,
    data: realtimePayload(input.action, input.entityType, input.entityId, input.after),
    editionId: metadata.edition_id,
  });
}

export type DomainEventInput = {
  aggregateType: string;
  aggregateId: string;
  type: string;
  /** The aggregate's own version. Leave it out when it has none: the next free one is used. */
  version?: number;
  payload: unknown;
  metadata?: Record<string, unknown>;
};

const VERSION_ATTEMPTS = 3;

/** Two writers can pick the same next version: the one that loses asks again. */
async function insertDomainEvent(
  dbWrite: Database,
  input: DomainEventInput,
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

export async function emitDomainEvent(dbWrite: Database, input: DomainEventInput): Promise<void> {
  const metadata = withEdition(input.metadata, auditEditionId({
    metadata: input.metadata,
    after: input.payload,
    entityType: input.aggregateType,
    entityId: input.aggregateId,
  }));
  await insertDomainEvent(dbWrite, input, metadata);
  await publishRealtimeFanout({
    room: realtimeRoom(input.metadata, input.payload, input.aggregateType, input.aggregateId),
    event: input.type,
    data: realtimePayload(input.type, input.aggregateType, input.aggregateId, input.payload),
    editionId: metadata.edition_id,
  });
}

export function createAuditWriter(dbWrite: Database): AuditWriter {
  return (input) => recordAudit(dbWrite, input);
}

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function presentAuditRow(
  row: typeof auditLogs.$inferSelect,
  actor?: { username: string; avatarUrl: string | null } | null,
) {
  const meta = asObject(row.metadata);
  return {
    id: row.id,
    action: row.action,
    resource_type: row.entityType,
    resource_id: row.entityId,
    occurred_at: row.createdAt,
    actor_id: row.actor_id,
    actor_name: actor?.username ?? (typeof meta.actor_name === 'string' ? meta.actor_name : null),
    actor_avatar: actor?.avatarUrl ?? (typeof meta.actor_avatar === 'string' ? meta.actor_avatar : null),
    actor_kind: typeof meta.actor_kind === 'string' ? meta.actor_kind : (actor ? 'user' : 'system'),
    before: asObject(row.before),
    after: asObject(row.after),
    request_id: typeof meta.request_id === 'string' ? meta.request_id : null,
    ip: typeof meta.ip === 'string' ? meta.ip : null,
    user_agent: typeof meta.user_agent === 'string' ? meta.user_agent : null,
    edition_id: auditEditionId({ ...row, metadata: meta }),
    subject: null as null | {
      title?: string;
      subtitle?: string;
      image?: string;
      status?: string;
      missing?: boolean;
      facts?: Array<{ key: string; value: string }>;
    },
  };
}

/** `auditEditionId` in SQL: entries written before the edition was always in `metadata`. */
const editionOfLog = sql`coalesce(
  ${auditLogs.metadata}->>'edition_id',
  ${auditLogs.after}->>'edition_id',
  ${auditLogs.before}->>'edition_id',
  case when ${auditLogs.entityType} = 'edition' then ${auditLogs.entityId} end
)`;

/** What the audit views ask the modules that own people, editions and tournaments. */
export type AuditDirectory = {
  people(userIds: number[]): Promise<Array<{ id: number; name: string; avatarUrl: string | null }>>;
  userIdsNamed(needle: string): Promise<number[]>;
  editionsOfGuild(guildId: string): Promise<Array<{
    editionId: number; editionName: string; tournamentId: number; tournamentName: string;
  }>>;
};

/** Each row with its actor, when the actor is a user. */
async function presentRows(directory: AuditDirectory, rows: Array<typeof auditLogs.$inferSelect>) {
  const ids = [...new Set(rows.flatMap((row) => (row.actor_id == null ? [] : [row.actor_id])))];
  const people = new Map((ids.length ? await directory.people(ids) : []).map((person) => [person.id, person]));
  return rows.map((row) => {
    const person = row.actor_id == null ? undefined : people.get(row.actor_id);
    return presentAuditRow(row, person ? { username: person.name, avatarUrl: person.avatarUrl } : null);
  });
}

export async function listAuditByEdition(
  dbRead: Database,
  directory: AuditDirectory,
  editionId: number,
  query: Record<string, string> = {},
) {
  const where = sql`${editionOfLog} = ${String(editionId)}`;
  const paged = query.page != null && String(query.page).trim() !== '';
  const limit = paged ? Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), 100) : 200;
  const page = paged ? Math.max(Math.trunc(Number(query.page)) || 1, 1) : 1;
  const needle = (query.q ?? '').trim();
  const filters = [where];
  if (needle) {
    const pattern = `%${needle}%`;
    const actors = await directory.userIdsNamed(needle);
    filters.push(or(
      ilike(auditLogs.action, pattern),
      ilike(auditLogs.entityType, pattern),
      actors.length ? inArray(auditLogs.actor_id, actors) : undefined,
    )!);
  }
  if (query.action) filters.push(eq(auditLogs.action, query.action));
  if (query.resource) filters.push(eq(auditLogs.entityType, query.resource));
  if (query.from) filters.push(sql`${auditLogs.createdAt} >= ${query.from}::date`);
  if (query.to) filters.push(sql`${auditLogs.createdAt} < (${query.to}::date + interval '1 day')`);
  const scoped = filters.length === 1 ? filters[0]! : and(...filters);
  const [totalRow] = paged
    ? await dbRead.select({ count: sql<number>`count(*)` }).from(auditLogs).where(scoped)
    : [{ count: 0 }];
  const rows = await dbRead
    .select()
    .from(auditLogs)
    .where(scoped)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .offset(paged ? (page - 1) * limit : 0);
  const items = await presentRows(directory, rows);
  if (!paged) return items;
  const total = Number(totalRow?.count ?? 0);
  const facetRows = await dbRead
    .selectDistinct({ action: auditLogs.action, resource: auditLogs.entityType })
    .from(auditLogs)
    .where(where);
  return {
    items,
    meta: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit) || 1),
      facets: {
        actions: [...new Set(facetRows.map((row) => row.action).filter(Boolean))].sort(),
        resources: [...new Set(facetRows.map((row) => row.resource).filter(Boolean))].sort(),
      },
    },
  };
}

export async function getAuditByEdition(
  dbRead: Database,
  directory: AuditDirectory,
  editionId: number,
  logId: number,
) {
  const rows = await dbRead.select().from(auditLogs)
    .where(and(eq(auditLogs.id, logId), sql`${editionOfLog} = ${String(editionId)}`))
    .limit(1);
  const [item] = await presentRows(directory, rows);
  return item ?? null;
}

export async function listAuditByGuild(dbRead: Database, directory: AuditDirectory, guildId: string) {
  const editions = new Map((await directory.editionsOfGuild(guildId)).map((row) => [String(row.editionId), row]));
  if (!editions.size) return [];
  const rows = await dbRead.select({ log: auditLogs, edition: sql<string>`${editionOfLog}` }).from(auditLogs)
    .where(inArray(editionOfLog, [...editions.keys()]))
    .orderBy(desc(auditLogs.createdAt))
    .limit(200);
  const items = await presentRows(directory, rows.map((row) => row.log));
  return items.map((item, index) => {
    const edition = editions.get(rows[index]!.edition)!;
    return {
      ...item,
      edition_id: edition.editionId,
      edition_name: edition.editionName,
      tournament_id: edition.tournamentId,
      tournament_name: edition.tournamentName,
    };
  });
}

export async function listEventsByEdition(dbRead: Database, editionId: number) {
  return dbRead.select().from(domainEvents)
    .where(sql`${domainEvents.metadata}->>'edition_id' = ${String(editionId)}`)
    .orderBy(desc(domainEvents.occurredAt));
}
