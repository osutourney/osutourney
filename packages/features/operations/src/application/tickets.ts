import { DomainError } from '@osutourney/domain-kit';
import type { CreateTicketDto, TicketListQuery, TicketStatus } from '@osutourney/contracts/tickets';
import type { TicketStore } from '../stores.js';

export type TicketAuditPort = (input: {
  actor_id: number;
  action: string;
  entityType: string;
  entityId: string;
  after?: unknown;
  metadata?: Record<string, unknown>;
}) => Promise<void>;

export class TicketClosedError extends DomainError {
  constructor() {
    super('Ticket is closed', 'conflict', 'TICKET_CLOSED');
  }
}

/** Replies are only accepted while the ticket is open; reopen it first. */
export function canReplyToTicket(status: string): boolean {
  return status === 'open';
}

export class TicketService {
  constructor(
    private readonly store: TicketStore,
    private readonly audit: TicketAuditPort,
  ) {}

  async list(guild_id: string, query: TicketListQuery & { page?: number; limit?: number; q?: string } = {}) {
    const filter = { guildId: guild_id, status: query.status, q: query.q?.trim() };
    const paged = query.page != null;
    const limit = paged ? Math.min(Math.max(query.limit ?? 20, 1), 100) : 200;
    const page = paged ? Math.max(query.page ?? 1, 1) : 1;
    const rows = await this.store.tickets(filter, { limit, offset: paged ? (page - 1) * limit : 0 });
    if (!paged) return rows;
    const total = await this.store.countTickets(filter);
    return {
      items: rows,
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit) || 1) },
    };
  }

  async get(guild_id: string, id: number) {
    const ticket = await this.store.ticket(guild_id, id);
    if (!ticket) return null;
    const messages = await this.store.messages(id);
    return { ticket, messages };
  }

  async create(guild_id: string, user_id: number, input: CreateTicketDto) {
    const ticket = await this.store.insertTicket({ guild_id, user_id, subject: input.subject, category: input.category });
    if (!ticket) throw new Error('Ticket could not be created');
    await this.store.insertMessage({ ticket_id: ticket.id, user_id, body: input.body });
    await this.audit({
      actor_id: user_id,
      action: 'ticket.created',
      entityType: 'support_ticket',
      entityId: String(ticket.id),
      after: { subject: ticket.subject, category: ticket.category },
      metadata: { guild_id },
    });
    return ticket;
  }

  /** Returns null when the ticket does not belong to the guild. */
  async reply(guild_id: string, id: number, user_id: number, body: string, fromSupport: boolean) {
    const found = await this.get(guild_id, id);
    if (!found) return null;
    if (!canReplyToTicket(found.ticket.status)) throw new TicketClosedError();
    const message = await this.store.insertMessage({ ticket_id: id, user_id, body, fromSupport });
    await this.store.updateTicket(id, { updatedAt: new Date() });
    await this.audit({
      actor_id: user_id,
      action: 'ticket.replied',
      entityType: 'support_ticket',
      entityId: String(id),
      metadata: { guild_id, fromSupport },
    });
    return message ?? null;
  }

  /** Returns null when the ticket does not belong to the guild. */
  async setStatus(guild_id: string, id: number, actor_id: number, status: TicketStatus) {
    const found = await this.get(guild_id, id);
    if (!found) return null;
    if (found.ticket.status === status) return found.ticket;
    const ticket = await this.store.updateTicket(id, { status, updatedAt: new Date() });
    await this.audit({
      actor_id,
      action: 'ticket.status_changed',
      entityType: 'support_ticket',
      entityId: String(id),
      after: { status },
      metadata: { guild_id, from: found.ticket.status },
    });
    return ticket ?? null;
  }
}
