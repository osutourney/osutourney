import type { auditLogs, domainEvents } from '@osutourney/database/audit';

export type AuditLogRow = typeof auditLogs.$inferSelect;
export type DomainEventRow = typeof domainEvents.$inferSelect;

export type NewDomainEvent = {
  aggregateType: string;
  aggregateId: string;
  type: string;
  /** The aggregate's own version. Leave it out when it has none: the next free one is used. */
  version?: number;
  payload: unknown;
};

/** Narrows the entries of an edition. `text` also matches the entries of `actorIds`. */
export type AuditLogFilter = {
  editionId: number;
  text?: string;
  actorIds?: number[];
  action?: string;
  resource?: string;
  /** Days, both included. */
  from?: string;
  to?: string;
};

export interface AuditStore {
  appendLog(entry: typeof auditLogs.$inferInsert): Promise<unknown>;
  insertEvent(event: NewDomainEvent, metadata: Record<string, unknown>): Promise<void>;
  countLogs(filter: AuditLogFilter): Promise<number>;
  /** Newest first. */
  listLogs(filter: AuditLogFilter, window: { limit: number; offset: number }): Promise<AuditLogRow[]>;
  /** Every action and resource the edition has entries of, repeated or not. */
  logFacets(editionId: number): Promise<Array<{ action: string; resource: string }>>;
  findLog(editionId: number, logId: number): Promise<AuditLogRow | undefined>;
  /** Newest entries of any of these editions, each with the edition it belongs to. */
  listLogsOfEditions(editionIds: string[], limit: number): Promise<Array<{ log: AuditLogRow; edition: string }>>;
  listEvents(editionId: number): Promise<DomainEventRow[]>;
}

/** What the audit views ask the modules that own people, editions and tournaments. */
export type AuditDirectory = {
  people(userIds: number[]): Promise<Array<{ id: number; name: string; avatarUrl: string | null }>>;
  userIdsNamed(needle: string): Promise<number[]>;
  editionsOfGuild(guildId: string): Promise<Array<{
    editionId: number; editionName: string; tournamentId: number; tournamentName: string;
  }>>;
};
