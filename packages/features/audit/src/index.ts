import { parseUserId, REALTIME_CHANNEL } from '@osutourney/contracts';
import { and, desc, eq, or, sql } from 'drizzle-orm';
import {
  auditLogs,
  domainEvents,
  editions,
  isUniqueViolation,
  jobRuns,
  tournaments,
  users,
  type Database,
} from '@osutourney/database';
import { Redis } from 'ioredis';
import { auditActorId, auditEditionId } from './context.js';

export { runWithAuditContext, type AuditContext } from './context.js';

export { REALTIME_CHANNEL };
export type RealtimeEnvelope = { room: string; event: string; data: unknown };
let publisher: Redis | undefined;
let publisherUrl: string | undefined;
let publisherDown = false;
let warnedUnconfigured = false;

/** Longest a write waits for Redis to take what it publishes. */
const PUBLISH_TIMEOUT_MS = 1_000;

/** Each process that writes calls this once at boot; without it nothing is published. */
export function configureRealtime(redisUrl: string): void {
  if (redisUrl === publisherUrl) return;
  publisher?.disconnect();
  publisher = undefined;
  publisherDown = false;
  publisherUrl = redisUrl;
}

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

/**
 * Redis counter bumped on every realtime fan-out to `edition:{id}` (every audit entry and
 * domain event of the edition). Read caches put it in their keys, so any change to an
 * edition invalidates them without listing what changed.
 */
export function editionGenerationKey(editionId: number | string): string {
  return `ot:edition-gen:${editionId}`;
}

/** Same counter for what a tournament page shows, bumped by `invalidateTournamentReads`. */
export function tournamentGenerationKey(tournamentId: number | string): string {
  return `ot:tournament-gen:${tournamentId}`;
}

function getPublisher(): Redis | undefined {
  if (!publisherUrl) {
    if (!warnedUnconfigured) console.warn('Realtime is not configured: call configureRealtime at boot');
    warnedUnconfigured = true;
    return undefined;
  }
  if (!publisher) {
    const redis = new Redis(publisherUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: PUBLISH_TIMEOUT_MS,
      commandTimeout: PUBLISH_TIMEOUT_MS,
    });
    // An instance that `configureRealtime` replaced must not report for the current one.
    redis.on('error', () => undefined);
    redis.on('close', () => { if (publisher === redis) publisherDown = true; });
    redis.on('ready', () => { if (publisher === redis) publisherDown = false; });
    publisher = redis;
  }
  return publisher;
}

/**
 * Sends one command and waits for it, except while Redis is known to be down: then the command
 * stays queued for a quick reconnect and the write that published it goes on. A failure is
 * only logged, and no command waits longer than `PUBLISH_TIMEOUT_MS`.
 */
async function send(command: (redis: Redis) => Promise<unknown>, failure: string): Promise<void> {
  const redis = getPublisher();
  if (!redis) return;
  const sent = command(redis).then(
    () => undefined,
    (error: unknown) => console.warn(failure, error),
  );
  if (!publisherDown) await sent;
}

async function bumpGenerations(keys: string[]): Promise<void> {
  await send((redis) => Promise.all(keys.map((key) => redis.incr(key))), 'Read cache generation bump failed');
}

/** A tournament's settings (language, time zone, brand) show on its page and on every edition. */
export function invalidateTournamentReads(tournamentId: number, editionIds: number[]): Promise<void> {
  return bumpGenerations([tournamentGenerationKey(tournamentId), ...editionIds.map(editionGenerationKey)]);
}

export async function publishRealtime(envelope: RealtimeEnvelope): Promise<void> {
  await send((redis) => redis.publish(REALTIME_CHANNEL, JSON.stringify(envelope)), 'Realtime publish failed');
}

/** Job counters the screenings page draws from the event itself. */
const PROGRESS_FIELDS = ['job_run_id', 'status', 'total', 'done', 'approved', 'skipped', 'failed'] as const;

/**
 * What a room receives: which entity changed, never its row. Guests may join `edition:{id}` and
 * any signed-in user the other rooms, while rows hold staff notes, appeals, unrevealed maps…
 * Clients refetch through the API, which checks who is asking.
 */
function realtimePayload(
  event: string,
  entityType: string,
  entityId: string | null | undefined,
  data: unknown,
): Record<string, unknown> {
  const payload: Record<string, unknown> = { entity_type: entityType, entity_id: entityId ?? null };
  if (event.startsWith('screening.auto_approve.')) {
    const progress = asObject(data);
    for (const field of PROGRESS_FIELDS) if (field in progress) payload[field] = progress[field];
  }
  return payload;
}

/** Publish to the primary room and also to `edition:{id}` when available. */
async function publishRealtimeFanout(input: {
  room: string | undefined;
  event: string;
  data: Record<string, unknown>;
  editionId?: unknown;
}): Promise<void> {
  const rooms = new Set<string>();
  if (input.room) rooms.add(input.room);
  const { editionId } = input;
  if (typeof editionId === 'number' && Number.isInteger(editionId)) {
    rooms.add(`edition:${editionId}`);
  } else if (typeof editionId === 'string' && /^\d+$/.test(editionId)) {
    rooms.add(`edition:${editionId}`);
  }
  for (const room of rooms) {
    if (room.startsWith('edition:')) await bumpGenerations([editionGenerationKey(room.slice('edition:'.length))]);
    await publishRealtime({ room, event: input.event, data: input.data });
  }
}

function realtimeRoom(
  metadata: Record<string, unknown> | undefined,
  data: unknown,
  entityType: string,
  entityId: string | null | undefined,
): string | undefined {
  const payload = data !== null && typeof data === 'object' ? data as Record<string, unknown> : {};
  if (typeof metadata?.room === 'string') return metadata.room;
  const editionId = metadata?.edition_id ?? payload.edition_id;
  if (typeof editionId === 'number' && Number.isInteger(editionId)) return `edition:${editionId}`;
  if (typeof editionId === 'string' && editionId.length > 0) return `edition:${editionId}`;
  const lobbyId = payload.lobby_id ?? (entityType === 'lobby' ? entityId : undefined);
  if (typeof lobbyId === 'number' && Number.isInteger(lobbyId)) return `lobby:${lobbyId}`;
  if (typeof lobbyId === 'string' && lobbyId.length > 0) return `lobby:${lobbyId}`;
  const roomTypes: Record<string, string> = {
    team: 'team',
    match: 'match',
    round: 'round',
    mappool: 'mappool',
    team_sheet: 'team-sheet',
    team_workspace: 'team-workspace',
    bracket_node: 'bracket-node',
  };
  if (entityId && roomTypes[entityType]) {
    return `${roomTypes[entityType]}:${entityId}`;
  }
  return undefined;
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

export async function listAuditByEdition(
  dbRead: Database,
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
    filters.push(sql`(
      ${auditLogs.action} ilike ${`%${needle}%`}
      or ${auditLogs.entityType} ilike ${`%${needle}%`}
      or coalesce(${users.username}, '') ilike ${`%${needle}%`}
    )`);
  }
  if (query.action) filters.push(eq(auditLogs.action, query.action));
  if (query.resource) filters.push(eq(auditLogs.entityType, query.resource));
  if (query.from) filters.push(sql`${auditLogs.createdAt} >= ${query.from}::date`);
  if (query.to) filters.push(sql`${auditLogs.createdAt} < (${query.to}::date + interval '1 day')`);
  const scoped = filters.length === 1 ? filters[0]! : and(...filters);
  const [totalRow] = paged
    ? await dbRead.select({ count: sql<number>`count(*)` }).from(auditLogs).leftJoin(users, eq(auditLogs.actor_id, users.id)).where(scoped)
    : [{ count: 0 }];
  const rows = await dbRead
    .select({
      log: auditLogs,
      username: users.username,
      avatarUrl: users.avatarUrl,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actor_id, users.id))
    .where(scoped)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .offset(paged ? (page - 1) * limit : 0);
  const items = rows.map((row) =>
    presentAuditRow(
      row.log,
      row.username ? { username: row.username, avatarUrl: row.avatarUrl } : null,
    ),
  );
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
  editionId: number,
  logId: number,
) {
  const [row] = await dbRead
    .select({
      log: auditLogs,
      username: users.username,
      avatarUrl: users.avatarUrl,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actor_id, users.id))
    .where(and(
      eq(auditLogs.id, logId),
      sql`${editionOfLog} = ${String(editionId)}`,
    ))
    .limit(1);
  if (!row) return null;
  return presentAuditRow(
    row.log,
    row.username ? { username: row.username, avatarUrl: row.avatarUrl } : null,
  );
}

export async function listAuditByGuild(dbRead: Database, guildId: string) {
  const rows = await dbRead
    .select({
      log: auditLogs,
      username: users.username,
      avatarUrl: users.avatarUrl,
      editionId: editions.id,
      editionName: editions.name,
      tournamentId: tournaments.id,
      tournamentName: tournaments.name,
    })
    .from(auditLogs)
    .innerJoin(editions, sql`${editionOfLog} = ${editions.id}::text`)
    .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
    .leftJoin(users, eq(auditLogs.actor_id, users.id))
    .where(eq(tournaments.guild_id, guildId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(200);
  return rows.map((row) => ({
    ...presentAuditRow(
      row.log,
      row.username ? { username: row.username, avatarUrl: row.avatarUrl } : null,
    ),
    edition_id: row.editionId,
    edition_name: row.editionName,
    tournament_id: row.tournamentId,
    tournament_name: row.tournamentName,
  }));
}

export async function listEventsByEdition(dbRead: Database, editionId: number) {
  return dbRead.select().from(domainEvents)
    .where(sql`${domainEvents.metadata}->>'edition_id' = ${String(editionId)}`)
    .orderBy(desc(domainEvents.occurredAt));
}

export async function listJobRuns(
  dbRead: Database,
  opts?: { jobName?: string; status?: string; limit?: number; page?: number; q?: string },
) {
  const jobName = typeof opts === 'string' ? opts : opts?.jobName;
  const status = typeof opts === 'object' ? opts?.status : undefined;
  const limit = typeof opts === 'object' && opts?.limit ? opts.limit : 100;
  const page = typeof opts === 'object' ? opts?.page : undefined;
  const needle = typeof opts === 'object' ? opts?.q?.trim() : '';

  const filters = [];
  if (jobName) filters.push(eq(jobRuns.jobName, jobName));
  if (status) filters.push(eq(jobRuns.status, status));
  if (needle) {
    const pattern = `%${needle}%`;
    filters.push(or(
      sql`${jobRuns.jobName} ilike ${pattern}`,
      sql`${jobRuns.jobId} ilike ${pattern}`,
      sql`${jobRuns.error} ilike ${pattern}`,
    ));
  }

  const where = filters.length === 0 ? undefined : filters.length === 1 ? filters[0] : and(...filters);
  const offset = page ? (Math.max(page, 1) - 1) * limit : 0;
  const list = dbRead.select().from(jobRuns);
  const items = where
    ? await list.where(where).orderBy(desc(jobRuns.createdAt)).limit(limit).offset(offset)
    : await list.orderBy(desc(jobRuns.createdAt)).limit(limit).offset(offset);
  if (!page) return items;
  const countQuery = dbRead.select({ value: sql<number>`count(*)` }).from(jobRuns);
  const [totalRow] = where ? await countQuery.where(where) : await countQuery;
  const total = Number(totalRow?.value ?? 0);
  return {
    items,
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit) || 1) },
  };
}
