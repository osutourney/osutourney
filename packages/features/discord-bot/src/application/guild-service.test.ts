import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiscordGuildService, DiscordUnavailableError } from './guild-service.js';

const answers = (status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status })));

afterEach(() => vi.unstubAllGlobals());

describe('role writes that fail', () => {
  it('log what Discord answered, which the status alone does not say', async () => {
    const body = { code: 50035, message: 'Invalid Form Body', errors: { user_id: 'not snowflake' } };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status: 400 })));
    const written = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await new DiscordGuildService('token').addMemberRole('g', 'u', 'r');

    expect(JSON.parse(String(written.mock.calls[0]?.[0]))).toMatchObject({
      message: 'discord.role_write_refused',
      roleId: 'r',
      error: 'discord_api_error:400',
      discordCode: 50035,
      discordDetail: 'Invalid Form Body {"user_id":"not snowflake"}',
    });
    written.mockRestore();
  });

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
