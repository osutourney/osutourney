/** Staff announcements of an edition: a showcase, a seed reveal, whatever they schedule. */
import type { AuditRecorder } from '@osutourney/audit';
import type { CreateEventDto, EditionEventView, UpdateEventDto } from '@osutourney/contracts/events';
import { DomainError } from '@osutourney/domain-kit';
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityStore, EventRow, EventStore } from '../../stores.js';
import { editionCalendar } from './calendar-file.js';
import { calendarSignature } from './calendar-sync.js';

export function eventView(row: EventRow): EditionEventView {
  return {
    id: row.id,
    edition_id: row.edition_id,
    kind: row.kind as EditionEventView['kind'],
    title: row.title,
    description: row.description,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    status: row.status as EditionEventView['status'],
    audience: row.audience as EditionEventView['audience'],
    links: row.links,
    published: row.published,
    discordError: row.discordError,
    discordChannelId: row.discordChannelId,
    discordRoleId: row.discordRoleId,
  };
}

export class EventService {
  private readonly store: EventStore;

  constructor(
    store: Pick<CommunityStore, 'events'>,
    private readonly sources: CommunitySources,
    private readonly audit: AuditRecorder,
  ) {
    this.store = store.events;
  }

  async list(editionId: number): Promise<EditionEventView[]> {
    return (await this.store.ofEdition(editionId)).map(eventView);
  }

  /** What anyone may see: nothing of a draft edition, and no hidden event. */
  async listPublic(editionId: number): Promise<EditionEventView[]> {
    const edition = await this.sources.edition(editionId);
    if (!edition || edition.status === 'draft') return [];
    return (await this.store.ofEdition(editionId))
      .filter((row) => row.published)
      .map((row) => ({ ...eventView(row), discordError: null, discordChannelId: null, discordRoleId: null }));
  }

  /** Matches and published events as an `.ics` file. */
  calendar(editionId: number) {
    return editionCalendar({ events: this.store }, this.sources, editionId);
  }

  async create(editionId: number, input: CreateEventDto, actorId: number) {
    const created = await this.store.create({ ...input, edition_id: editionId, created_by: actorId });
    await this.record('event.create', created, { after: created });
    return eventView(created);
  }

  async update(editionId: number, id: number, input: UpdateEventDto) {
    const before = await this.require(editionId, id);
    const startsAt = input.startsAt ?? before.startsAt;
    const endsAt = input.endsAt === undefined ? before.endsAt : input.endsAt;
    if (endsAt && endsAt <= startsAt) throw DomainError.invalid('The end must be after the start');
    const updated = await this.store.update(id, { ...input, updatedAt: new Date() });
    await this.record('event.update', updated!, { before, after: updated });
    return eventView(updated!);
  }

  /** Deleting what Discord still shows would leave it there: cancel it, then delete it. */
  async remove(editionId: number, id: number) {
    const before = await this.require(editionId, id);
    if (before.discordEventId && (before.status === 'scheduled' || before.discordSynced !== calendarSignature(before))) {
      throw DomainError.conflict('Cancel the event and wait a minute for Discord to follow');
    }
    await this.store.remove(id);
    await this.record('event.delete', before, { before });
    return eventView(before);
  }

  private async require(editionId: number, id: number) {
    const row = await this.store.get(id);
    if (!row || row.edition_id !== editionId) throw DomainError.notFound('Event not found');
    return row;
  }

  private record(action: string, row: EventRow, change: { before?: unknown; after?: unknown }) {
    return this.audit({
      action, entityType: 'event', entityId: String(row.id), ...change, metadata: { edition_id: row.edition_id },
    });
  }
}
