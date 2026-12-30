import { describe, expect, it, vi } from 'vitest';
import { honoringRateLimit } from '../index.js';

const refused = () => new Response('', { status: 429, headers: { 'retry-after': '2' } });

describe('honoringRateLimit', () => {
  it('waits what Discord asks and sends again', async () => {
    const request = vi.fn(async () => new Response('ok')).mockImplementationOnce(async () => refused());
    const sleep = vi.fn(async () => undefined);
    expect((await honoringRateLimit(request, sleep)('https://x')).status).toBe(200);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it('gives up after a few tries', async () => {
    const request = vi.fn(async () => refused());
    expect((await honoringRateLimit(request, async () => undefined)('https://x')).status).toBe(429);
    expect(request).toHaveBeenCalledTimes(4);
  });
});
