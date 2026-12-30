import { describe, expect, it, vi } from 'vitest';
import { respondInTime } from './respond-in-time.js';

const interaction = { application_id: 'app', token: 'tok' };
const reply = { type: 4, data: { content: 'done' } };

describe('respondInTime', () => {
  it('answers directly when the command is quick', async () => {
    const fetchImpl = vi.fn();
    expect(await respondInTime(interaction, Promise.resolve(reply), vi.fn(), { fetchImpl })).toEqual(reply);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('acknowledges a slow command and sends its answer later', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}'));
    const slow = new Promise<typeof reply>((resolve) => setTimeout(() => resolve(reply), 20));

    expect(await respondInTime(interaction, slow, vi.fn(), { fetchImpl, withinMs: 5 })).toMatchObject({ type: 5 });
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledWith(
      'https://discord.com/api/v10/webhooks/app/tok/messages/@original',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify(reply.data) }),
    ));
  });
});
