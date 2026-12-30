import { describe, expect, it, vi } from 'vitest';
import {
  hasBotCommand, listCatalogCommandPaths, registerDiscordApplicationCommands,
  toDiscordRegistrationPayloads,
} from './bot-commands.catalog.js';
import { implementedBotCommandPaths, listMissingBotCommandHandlers, validStatusTransition } from '../index.js';

describe('bot command catalog', () => {
  it('contains lobby.import-scores and mutate lobby paths', () => {
    expect(hasBotCommand('lobby.import-scores')).toBe(true);
    expect(hasBotCommand('lobby.schedule')).toBe(true);
    expect(hasBotCommand('lobby.set-referee')).toBe(true);
  });

  it('lists fully-qualified catalog paths', () => {
    const paths = listCatalogCommandPaths();
    expect(paths).toContain('help');
    expect(paths).toContain('bot.ping');
    expect(paths).toContain('schedule.confirm');
    expect(paths).toContain('lobby.lock-scores');
  });

  it('has handlers for every catalog path', () => {
    expect(listMissingBotCommandHandlers(implementedBotCommandPaths)).toEqual([]);
  });

  it('exports Discord API registration payloads with options', () => {
    const payloads = toDiscordRegistrationPayloads();
    const lobby = payloads.find((entry) => entry.name === 'lobby');
    expect(lobby?.options?.some((opt) => opt.name === 'import-scores')).toBe(true);
    const importScores = lobby?.options?.find((opt) => opt.name === 'import-scores') as
      | { options?: Array<{ name: string; type?: number }> }
      | undefined;
    expect(importScores?.options?.map((opt) => opt.name)).toEqual(
      expect.arrayContaining(['lobby_id', 'osu_match_id', 'payload']),
    );
    const locked = lobby?.options?.find((opt) => opt.name === 'lock-scores') as
      | { options?: Array<{ name: string; type?: number }> }
      | undefined;
    expect(locked?.options?.find((opt) => opt.name === 'locked')?.type).toBe(5);
    const help = payloads.find((entry) => entry.name === 'help');
    expect(help?.options).toEqual([]);
  });

  it('PUTs registration payloads to Discord (guild or global)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ id: '1', name: 'lobby' }],
      text: async () => '',
    });
    const result = await registerDiscordApplicationCommands({
      botToken: 'token',
      applicationId: 'app',
      guildId: 'guild-1',
      fetchImpl: fetchImpl as never,
    });
    expect(result).toEqual(expect.objectContaining({
      scope: 'guild', guildId: 'guild-1', count: 1,
    }));
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://discord.com/api/v10/applications/app/guilds/guild-1/commands',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({ Authorization: 'Bot token' }),
      }),
    );
    const body = JSON.parse((fetchImpl.mock.calls[0]?.[1] as { body: string }).body) as unknown[];
    expect(body.some((entry) => (entry as { name: string }).name === 'lobby')).toBe(true);
  });

  it('validates edition status transitions', () => {
    expect(validStatusTransition('draft', 'registration')).toBe(true);
    expect(validStatusTransition('active', 'completed')).toBe(true);
    expect(validStatusTransition('draft', 'completed')).toBe(false);
  });
});
