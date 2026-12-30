/** The rules bound to the database each caller hands in: its own connection or its transaction. */
import type { Database } from '@osutourney/database';
import { auditLogs, domainEvents } from '@osutourney/database/audit';
import { writeAudit, writeDomainEvent, type AuditInput, type AuditWriter, type DomainEventInput } from '../application/recording.js';
import type { AuditDirectory } from '../stores.js';
import { editionAuditEntry, editionAuditPage, guildAuditLog } from '../application/views.js';
import { insertDomainEvent } from './outbox.js';
import { createAuditStore } from './store.js';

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

/** Records an event for the worker to act on: see `relayOutbox`. No realtime fan-out. */
export function recordOutboxEvent(
  dbWrite: Database, input: { aggregateType: string; aggregateId: string; type: string; payload: unknown },
) {
  return insertDomainEvent(dbWrite, input, {});
}

export function recordAudit(dbWrite: Database, input: AuditInput): Promise<void> {
  return writeAudit(createAuditStore(dbWrite), input);
}

export function createAuditWriter(dbWrite: Database): AuditWriter {
  return (input) => recordAudit(dbWrite, input);
}

export function emitDomainEvent(dbWrite: Database, input: DomainEventInput): Promise<void> {
  return writeDomainEvent(createAuditStore(dbWrite), input);
}

export function listAuditByEdition(
  dbRead: Database, directory: AuditDirectory, editionId: number, query?: Record<string, string>,
) {
  return editionAuditPage(createAuditStore(dbRead), directory, editionId, query);
}

export function getAuditByEdition(dbRead: Database, directory: AuditDirectory, editionId: number, logId: number) {
  return editionAuditEntry(createAuditStore(dbRead), directory, editionId, logId);
}

export function listAuditByGuild(dbRead: Database, directory: AuditDirectory, guildId: string) {
  return guildAuditLog(createAuditStore(dbRead), directory, guildId);
}

export function listEventsByEdition(dbRead: Database, editionId: number) {
  return createAuditStore(dbRead).listEvents(editionId);
}
