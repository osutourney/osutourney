import type { DbPair } from '@osutourney/database';
import { supportTicketMessages, supportTickets } from '@osutourney/database/operations';
import { and, asc, desc, eq, ilike, sql } from 'drizzle-orm';
import type { TicketFilter, TicketStore } from '../stores.js';

function matching({ guildId, status, q }: TicketFilter) {
  const filters = [eq(supportTickets.guild_id, guildId)];
  if (status) filters.push(eq(supportTickets.status, status));
  if (q) filters.push(ilike(supportTickets.subject, `%${q}%`));
  return filters.length === 1 ? filters[0]! : and(...filters);
}

/** The ticket tables over a database. */
export function createTicketStore(db: DbPair): TicketStore {
  return {
    tickets: (filter, { limit, offset }) => db.dbRead
      .select()
      .from(supportTickets)
      .where(matching(filter))
      .orderBy(desc(supportTickets.updatedAt))
      .limit(limit)
      .offset(offset),
    async countTickets(filter) {
      const [row] = await db.dbRead.select({ count: sql<number>`count(*)` }).from(supportTickets).where(matching(filter));
      return Number(row?.count ?? 0);
    },
    async ticket(guildId, id) {
      const [ticket] = await db.dbRead
        .select()
        .from(supportTickets)
        .where(and(eq(supportTickets.id, id), eq(supportTickets.guild_id, guildId)))
        .limit(1);
      return ticket;
    },
    messages: (ticketId) => db.dbRead
      .select()
      .from(supportTicketMessages)
      .where(eq(supportTicketMessages.ticket_id, ticketId))
      .orderBy(asc(supportTicketMessages.createdAt)),
    async insertTicket(values) {
      const [ticket] = await db.dbWrite.insert(supportTickets).values(values).returning();
      return ticket;
    },
    async insertMessage(values) {
      const [message] = await db.dbWrite.insert(supportTicketMessages).values(values).returning();
      return message;
    },
    async updateTicket(id, patch) {
      const [ticket] = await db.dbWrite.update(supportTickets).set(patch).where(eq(supportTickets.id, id)).returning();
      return ticket;
    },
  };
}
