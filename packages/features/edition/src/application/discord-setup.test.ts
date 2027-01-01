import { describe, expect, it, vi } from 'vitest';
import type { DiscordProvisioner } from '../domain/discord-provisioner.js';
import type { EditionRepository } from '../domain/index.js';
import { applyDiscordSetup, patchDiscordSetup } from './discord-setup.js';

const LINKED = '999999999999999999';
const ADMIN_ROLE = '888888888888888888';

const settings = {
  discordSetup: {
    categories: [{ id: 'main', name: 'Cup' }],
    roles: [{ key: 'host', name: 'Host' }],
    channels: [
      { key: 'announcements', name: 'announcements', enabled: true, categoryId: 'main' },
      { key: 'general', name: 'general', enabled: true, categoryId: 'main', discordChannelId: LINKED },
    ],
  },
};

function harness(options: { roles?: unknown[]; channels?: unknown[] } = {}) {
  let next = 0;
  let stored: Record<string, unknown> = structuredClone(settings);
  const calls: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];
  const discord: DiscordProvisioner = async (method, path, body) => {
    calls.push({ method, path, body: body as Record<string, unknown> });
    if (method === 'GET' && path === '/guilds/g/roles') return { ok: true, data: options.roles ?? [] };
    if (method === 'GET' && path === '/guilds/g/channels') {
      return { ok: true, data: options.channels ?? [{ id: LINKED, type: 0, name: 'general' }] };
    }
    return { ok: true, data: { id: `1000000000000000${++next + 10}` } };
  };
  const repo = {
    get: async () => ({ edition: { settings: stored }, tournament: { guild_id: 'g' } }),
    mergeSettings: vi.fn(async (_id: number, values: Record<string, unknown>) => { stored = { ...stored, ...values }; }),
    recordDiscordSetupApply: vi.fn(async () => ({})),
    update: vi.fn(),
  } as unknown as EditionRepository;
  return { repo, discord, calls, setup: () => stored.discordSetup as { channels: Array<Record<string, unknown>> } };
}

describe('applyDiscordSetup', () => {
  it('creates what is missing with its permissions, and leaves linked channels as they are', async () => {
    const { repo, discord, calls, setup } = harness();
    const { output } = await applyDiscordSetup(repo, 1, discord);

    expect(output.errors).toEqual([]);
    const created = calls.find((call) => call.method === 'POST' && call.body?.name === 'announcements')!;
    expect(created.body!.permission_overwrites).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'g' })]));
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
    expect(setup().channels.find((row) => row.key === 'announcements')!.discordChannelId).toBeDefined();
  });

  it('creates again, with permissions, a channel that is not in the server', async () => {
    const { repo, discord, calls } = harness({ channels: [] });
    await applyDiscordSetup(repo, 1, discord);

    expect(calls.some((call) => call.path === `/channels/${LINKED}`)).toBe(false);
    const again = calls.find((call) => call.method === 'POST' && call.body?.name === 'general')!;
    expect(again.body!.permission_overwrites).toBeDefined();
  });
});

describe('patchDiscordSetup', () => {
  const save = (roleId: string, roles: unknown[] = []) => {
    const { repo, discord } = harness({ roles });
    return patchDiscordSetup(repo, vi.fn(), 1, { roles: [{ key: 'host', mode: 'link', discordRoleId: roleId }] }, discord);
  };

  it('refuses a role of another server', async () => {
    await expect(save('777777777777777777')).rejects.toThrow('roles:host:not_in_server');
  });

  it('refuses to hand out a role that manages the server', async () => {
    const admin = { id: ADMIN_ROLE, name: 'Admin', color: 0, managed: false, permissions: '8', position: 3 };
    await expect(save(ADMIN_ROLE, [admin])).rejects.toThrow('roles:host:forbidden_role');
  });
});
