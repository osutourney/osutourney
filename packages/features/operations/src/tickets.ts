import { DomainError } from '@osutourney/domain-kit';
import type { CreateTicketDto, TicketListQuery, TicketStatus } from '@osutourney/contracts/tickets';
import { supportTicketMessages, supportTickets, type DbPair } from '@osutourney/database';
import { and, asc, desc, eq, ilike, sql } from 'drizzle-orm';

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
    private readonly db: DbPair,
    private readonly audit: TicketAuditPort,
  ) {}

  async list(guild_id: string, query: TicketListQuery & { page?: number; limit?: number; q?: string } = {}) {
    const filters = [eq(supportTickets.guild_id, guild_id)];
    if (query.status) filters.push(eq(supportTickets.status, query.status));
    if (query.q?.trim()) filters.push(ilike(supportTickets.subject, `%${query.q.trim()}%`));
    const where = filters.length === 1 ? filters[0]! : and(...filters);
    const paged = query.page != null;
    const limit = paged ? Math.min(Math.max(query.limit ?? 20, 1), 100) : 200;
    const page = paged ? Math.max(query.page ?? 1, 1) : 1;
    const rows = await this.db.dbRead
      .select()
      .from(supportTickets)
      .where(where)
      .orderBy(desc(supportTickets.updatedAt))
      .limit(limit)
      .offset(paged ? (page - 1) * limit : 0);
    if (!paged) return rows;
    const [totalRow] = await this.db.dbRead.select({ count: sql<number>`count(*)` }).from(supportTickets).where(where);
    const total = Number(totalRow?.count ?? 0);
    return {
      items: rows,
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit) || 1) },
    };
  }

  async get(guild_id: string, id: number) {
    const [ticket] = await this.db.dbRead
      .select()
      .from(supportTickets)
      .where(and(eq(supportTickets.id, id), eq(supportTickets.guild_id, guild_id)))
      .limit(1);
    if (!ticket) return null;
    const messages = await this.db.dbRead
      .select()
      .from(supportTicketMessages)
      .where(eq(supportTicketMessages.ticket_id, id))
      .orderBy(asc(supportTicketMessages.createdAt));
    return { ticket, messages };
  }

  async create(guild_id: string, user_id: number, input: CreateTicketDto) {
    const [ticket] = await this.db.dbWrite
      .insert(supportTickets)
      .values({ guild_id, user_id, subject: input.subject, category: input.category })
      .returning();
    if (!ticket) throw new Error('Ticket could not be created');
    await this.db.dbWrite
      .insert(supportTicketMessages)
      .values({ ticket_id: ticket.id, user_id, body: input.body });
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
    const [message] = await this.db.dbWrite
      .insert(supportTicketMessages)
      .values({ ticket_id: id, user_id, body, fromSupport })
      .returning();
    await this.db.dbWrite
      .update(supportTickets)
      .set({ updatedAt: new Date() })
      .where(eq(supportTickets.id, id));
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
    const [ticket] = await this.db.dbWrite
      .update(supportTickets)
      .set({ status, updatedAt: new Date() })
      .where(eq(supportTickets.id, id))
      .returning();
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
