import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Who is acting and on which edition, for the audit entries written while a request runs. Read
 * lazily: guards learn both after the context opens. Use cases may still pass their own values.
 */
export type AuditContext = {
  actorId?: () => string | number | null | undefined;
  editionId?: () => number | null | undefined;
};

const storage = new AsyncLocalStorage<AuditContext>();

export function runWithAuditContext<T>(context: AuditContext, run: () => T): T {
  return storage.run(context, run);
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function editionNumber(value: unknown): number | null {
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Edition an entry belongs to: named by the entry, else its own entity, else the request. */
export function auditEditionId(entry: {
  metadata?: Record<string, unknown>;
  after?: unknown;
  before?: unknown;
  entityType: string;
  entityId?: string | null;
}): number | null {
  return editionNumber(entry.metadata?.edition_id)
    ?? editionNumber(record(entry.after).edition_id)
    ?? editionNumber(record(entry.before).edition_id)
    ?? (entry.entityType === 'edition' ? editionNumber(entry.entityId) : null)
    ?? editionNumber(storage.getStore()?.editionId?.());
}

export function auditActorId(given: string | number | null | undefined): string | number | null {
  return given ?? storage.getStore()?.actorId?.() ?? null;
}
