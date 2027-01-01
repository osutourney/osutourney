import { describe, expect, it, vi } from 'vitest';
import type { DiscordProvisioner } from '../domain/discord-provisioner.js';
import type { EditionRepository } from '../domain/index.js';
import { applyDiscordSetup } from './discord-setup.js';

const settings = {
  discordSetup: {
    categories: [{ id: 'main', name: 'Cup' }],
    roles: [{ key: 'host', name: 'Host' }],
    channels: [
      { key: 'announcements', name: 'announcements', enabled: true, categoryId: 'main' },
      { key: 'general', name: 'general', enabled: true, categoryId: 'main', discordChannelId: '999999999999999999' },
    ],
  },
};

describe('applyDiscordSetup', () => {
  it('creates what is missing with its permissions, and leaves linked channels as they are', async () => {
    let next = 0;
    const calls: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];
    const discord: DiscordProvisioner = async (method, path, body) => {
      calls.push({ method, path, body: body as Record<string, unknown> });
      return { ok: true, data: { id: `1000000000000000${++next + 10}` } };
    };
    const repo = {
      get: async () => ({ edition: { settings }, tournament: { guild_id: 'g' } }),
      mergeSettings: vi.fn(),
      recordDiscordSetupApply: vi.fn(async () => ({})),
    } as unknown as EditionRepository;
    const { output } = await applyDiscordSetup(repo, 1, discord);

    expect(output.errors).toEqual([]);
    const created = calls.find((call) => call.body?.name === 'announcements')!;
    expect(created.body!.permission_overwrites).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'g' })]));
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  });
});
