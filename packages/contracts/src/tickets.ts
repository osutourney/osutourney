import { z } from 'zod';

export const TICKET_CATEGORIES = ['bug', 'question', 'billing', 'other'] as const;
export const ticketCategorySchema = z.enum(TICKET_CATEGORIES);
export type TicketCategory = z.infer<typeof ticketCategorySchema>;

export const TICKET_STATUSES = ['open', 'closed'] as const;
export const ticketStatusSchema = z.enum(TICKET_STATUSES);
export type TicketStatus = z.infer<typeof ticketStatusSchema>;

export const createTicketSchema = z.object({
  subject: z.string().trim().min(3).max(160),
  category: ticketCategorySchema.default('other'),
  body: z.string().trim().min(1).max(4000),
});
export type CreateTicketDto = z.infer<typeof createTicketSchema>;

export const replyTicketSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});
export type ReplyTicketDto = z.infer<typeof replyTicketSchema>;

export const updateTicketStatusSchema = z.object({ status: ticketStatusSchema });
export type UpdateTicketStatusDto = z.infer<typeof updateTicketStatusSchema>;

export const ticketListQuerySchema = z.object({
  status: ticketStatusSchema.optional(),
  q: z.string().trim().max(128).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
export type TicketListQuery = z.infer<typeof ticketListQuerySchema>;
