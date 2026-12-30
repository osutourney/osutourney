import { parseUserId } from '@osutourney/contracts/ids';
import { invalidateTournamentReads, publishRealtimeFanout, realtimePayload, realtimeRoom } from '@osutourney/realtime';
import { auditActorId, auditEditionId } from '../domain/context.js';
import type { AuditStore, NewDomainEvent } from '../stores.js';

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

export type DomainEventInput = NewDomainEvent & { metadata?: Record<string, unknown> };

function withEdition(metadata: Record<string, unknown> | undefined, editionId: number | null): Record<string, unknown> {
  return editionId == null ? metadata ?? {} : { ...metadata, edition_id: editionId };
}

/** Stores the entry with the context of the request and announces it. */
export async function writeAudit(store: AuditStore, input: AuditInput): Promise<void> {
  const actor = auditActorId(input.actor_id);
  const actorId = typeof actor === 'string' ? parseUserId(actor) : actor;
  const metadata = withEdition(input.metadata, auditEditionId(input));
  await store.appendLog({
    actor_id: actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    before: input.before,
    after: input.after,
    metadata,
  });
  // Whoever changes a tournament (API, bot, upload), its cached pages are read again.
  const tournamentId = input.entityType === 'tournament' ? Number(input.entityId) : NaN;
  if (Number.isInteger(tournamentId) && tournamentId > 0) await invalidateTournamentReads(tournamentId);
  await publishRealtimeFanout({
    // The entry's own metadata: the edition of the request must not replace the entity's room.
    room: realtimeRoom(input.metadata, input.after ?? input.before ?? {}, input.entityType, input.entityId),
    event: input.action,
    data: realtimePayload(input.action, input.entityType, input.entityId, input.after),
    editionId: metadata.edition_id,
  });
}

/** Stores the event with the edition it belongs to and announces it. */
export async function writeDomainEvent(store: AuditStore, input: DomainEventInput): Promise<void> {
  const metadata = withEdition(input.metadata, auditEditionId({
    metadata: input.metadata,
    after: input.payload,
    entityType: input.aggregateType,
    entityId: input.aggregateId,
  }));
  await store.insertEvent(input, metadata);
  await publishRealtimeFanout({
    room: realtimeRoom(input.metadata, input.payload, input.aggregateType, input.aggregateId),
    event: input.type,
    data: realtimePayload(input.type, input.aggregateType, input.aggregateId, input.payload),
    editionId: metadata.edition_id,
  });
}
