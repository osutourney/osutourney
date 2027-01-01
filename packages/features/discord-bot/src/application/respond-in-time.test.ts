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
    // Answered by hand: a timer of its own could beat the deadline on a busy machine.
    let finish!: (answer: typeof reply) => void;
    const slow = new Promise<typeof reply>((resolve) => { finish = resolve; });

    expect(await respondInTime(interaction, slow, vi.fn(), { fetchImpl, withinMs: 5 })).toMatchObject({ type: 5 });
    finish(reply);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledWith(
      'https://discord.com/api/v10/webhooks/app/tok/messages/@original',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify(reply.data) }),
    ));
  });

  it.each([
    [{ type: 7, data: { content: 'taken' } }, '/messages/@original', 'PATCH'],
    [{ type: 4, data: { content: 'no', flags: 64 } }, '', 'POST'],
  ])('acknowledges a slow button press and then sends %o', async (answer, suffix, method) => {
    const fetchImpl = vi.fn(async () => new Response('{}'));
    let finish!: (value: typeof answer) => void;
    const slow = new Promise<typeof answer>((resolve) => { finish = resolve; });

    expect(await respondInTime({ ...interaction, type: 3 }, slow, vi.fn(), { fetchImpl, withinMs: 5 })).toEqual({ type: 6 });
    finish(answer);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledWith(
      `https://discord.com/api/v10/webhooks/app/tok${suffix}`,
      expect.objectContaining({ method, body: JSON.stringify(answer.data) }),
    ));
  });
});
