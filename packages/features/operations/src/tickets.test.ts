import {
  createTicketSchema,
  replyTicketSchema,
  updateTicketStatusSchema,
} from '@osutourney/contracts/tickets';
import { describe, expect, it } from 'vitest';
import { canReplyToTicket } from './tickets.js';

describe('canReplyToTicket', () => {
  it('only accepts replies while open', () => {
    expect(canReplyToTicket('open')).toBe(true);
    expect(canReplyToTicket('closed')).toBe(false);
  });
});

describe('ticket contracts', () => {
  it('trims and defaults the category', () => {
    const parsed = createTicketSchema.parse({ subject: '  Bot offline  ', body: ' help ' });
    expect(parsed).toEqual({ subject: 'Bot offline', category: 'other', body: 'help' });
  });

  it('rejects short subjects and empty bodies', () => {
    expect(createTicketSchema.safeParse({ subject: 'ab', body: 'x' }).success).toBe(false);
    expect(replyTicketSchema.safeParse({ body: '   ' }).success).toBe(false);
  });

  it('only allows open or closed', () => {
    expect(updateTicketStatusSchema.safeParse({ status: 'open' }).success).toBe(true);
    expect(updateTicketStatusSchema.safeParse({ status: 'solved' }).success).toBe(false);
  });
});
