import { describe, expect, it } from 'vitest';
import {
  channelPermissionFlags, DISCORD_BOT_PERMISSIONS, discordChannelOverwrites, normalizeDiscordSetup, type DiscordSetupChannel,
} from './discord-setup.js';

const channel = (permissionPreset: string, rolePermissions = {}): DiscordSetupChannel => ({
  key: 'c', name: 'c', enabled: true, permissionPreset, rolePermissions,
});

describe('Discord setup permissions', () => {
  it('gives a custom role no overwrite of its own until the host sets one', () => {
    const ids = new Map([['custom_donor', '1']]);
    expect(discordChannelOverwrites(channel('public_chat'), ids, 'g').map((row) => row.id)).toEqual(['g']);
    expect(channelPermissionFlags(channel('public_chat'), 'custom_donor')).toEqual({ view: true, send: true });
  });

  it('lets every staff role read the schedule', () => {
    expect(channelPermissionFlags(channel('schedule'), 'streamer')).toEqual({ view: true, send: false });
  });

  it('drops ids that could change the path of a request', () => {
    const setup = normalizeDiscordSetup({
      roles: [{ key: 'host', discordRoleId: '../../channels/1' }],
      channels: [{ key: 'rules', discordChannelId: '1?x=2' }],
    });
    expect(setup.roles!.find((row) => row.key === 'host')!.discordRoleId).toBeUndefined();
    expect(setup.channels!.find((row) => row.key === 'rules')!.discordChannelId).toBeUndefined();
  });
});

describe('the bot invite', () => {
  const held = BigInt(DISCORD_BOT_PERMISSIONS);

  it('never asks for Administrator', () => {
    expect(held & (1n << 3n)).toBe(0n);
  });

  it('can mention roles, so their pings notify', () => {
    expect(held & (1n << 17n)).not.toBe(0n);
  });

  it('holds every permission it grants in a channel', () => {
    const announcements = { key: 'announcements', name: 'announcements', enabled: true } as const;
    for (const overwrite of discordChannelOverwrites(announcements, new Map([['host', '2']]), '1', '3')) {
      expect(BigInt(overwrite.allow) & ~held).toBe(0n);
    }
  });
});
