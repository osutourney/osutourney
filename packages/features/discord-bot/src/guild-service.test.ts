import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiscordGuildService, DiscordUnavailableError } from './guild-service.js';

const answers = (status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status })));

afterEach(() => vi.unstubAllGlobals());

describe('role writes that fail', () => {
  it('throw only for queued work and only when trying again may help', async () => {
    const queued = new DiscordGuildService('token', { retryable: true });
    answers(503);
    await expect(queued.addMemberRole('g', 'u', 'r')).rejects.toBeInstanceOf(DiscordUnavailableError);
    await expect(new DiscordGuildService('token').addMemberRole('g', 'u', 'r')).resolves.toBe(false);
    answers(403);
    await expect(queued.addMemberRole('g', 'u', 'r')).resolves.toBe(false);
  });

  it('do not create a role twice when the answer was lost', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout'); }));
    await expect(new DiscordGuildService('token', { retryable: true }).createRole('g', { name: 'a' })).resolves.toBeNull();
  });
});
