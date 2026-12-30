import type { Database } from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { describe, expect, it, vi } from 'vitest';
import { DiscordBotService, type DiscordBotActions, type DiscordBotData, type DiscordInteraction } from './index.js';

const edition = { id: 7, name: 'Cup', status: 'registration' };
const user = { id: 9, username: 'player' };

/** The rows each case needs; any read left out finds nothing. */
function botWith(rows: Partial<Record<keyof DiscordBotData, unknown>> = {}, actions: Partial<DiscordBotActions> = {}) {
  const lists = ['guildTournaments', 'guildEditions', 'users', 'teams', 'editionTeams', 'editionMatches'];
  const sources = new Proxy({}, {
    get: (_target, key: keyof DiscordBotData) => writes[key as keyof typeof writes] ?? (async () => rows[key] ?? (lists.includes(key) ? [] : undefined)),
  }) as DiscordBotData;
  const update = vi.fn(async () => undefined);
  const insert = vi.fn(async () => undefined);
  const writes = { scheduleLobby: update, createTournament: insert };
  // Audit entries go to the database handle: swallow them.
  const db = { insert: () => ({ values: async () => undefined }) } as unknown as Database;
  const port = { hasCapability: vi.fn(async () => true), ...actions } as unknown as DiscordBotActions;
  return { bot: new DiscordBotService(db, port, {} as never, sources), update, insert, port };
}

const command = (name: string, sub: string, options: Record<string, string | number> = {}, permissions = '0', locale = 'en-US'): DiscordInteraction => ({
  type: 2,
  locale,
  guild_id: '1',
  member: { user: { id: '5' }, permissions },
  data: { name, options: [{ name: sub, options: Object.entries(options).map(([key, value]) => ({ name: key, value })) }] },
});
const text = (reply: unknown) => (reply as { data: { content: string } }).data.content;

describe('bot permissions', () => {
  it('does not touch a lobby of another server', async () => {
    // The lobby exists, but its edition is not the one of this server.
    const { bot, update } = botWith({ guildEditions: [edition], userByDiscordId: user, lobby: { id: 99, edition_id: 8 } });
    const reply = await bot.handleInteraction(command('lobby', 'schedule', { id: 99, schedule_at: '2026-11-14T20:00:00Z' }));
    expect(text(reply)).toBe('Lobby not found.');
    expect(update).not.toHaveBeenCalled();
  });

  it('asks for the capability of the dashboard', async () => {
    const { bot, port } = botWith({ guildEditions: [edition], userByDiscordId: user }, { hasCapability: vi.fn(async () => false) });
    const reply = await bot.handleInteraction(command('mappool', 'publish', { id: 1 }));
    expect(text(reply)).toContain('do not have permission');
    expect(port.hasCapability).toHaveBeenCalledWith(7, 9, 'modifyMappools');
  });

  it('only lets a server administrator claim the tournament of the server', async () => {
    const { bot, insert } = botWith({ userByDiscordId: user });
    expect(text(await bot.handleInteraction(command('tournament', 'create', { name: 'Cup' })))).toContain('administrator');
    expect(insert).not.toHaveBeenCalled();
    const admin = botWith({ userByDiscordId: user });
    await admin.bot.handleInteraction(command('tournament', 'create', { name: 'Cup' }, '8'));
    expect(admin.insert).toHaveBeenCalled();
  });

  it('answers a broken rule with its message', async () => {
    const { bot } = botWith({ userByDiscordId: user, guildEditions: [edition] }, {
      invitePlayer: vi.fn(async () => { throw DomainError.forbidden('Only the captain can invite players'); }),
    });
    expect(text(await bot.handleInteraction(command('team', 'invite', { player: 'cookiezi' })))).toBe('Only the captain can invite players');
  });

  it('answers in the language of the tournament, whatever Discord uses', async () => {
    const rule = { invitePlayer: vi.fn(async () => { throw DomainError.forbidden('Only the captain can invite players'); }) };
    const { bot } = botWith(
      { userByDiscordId: user, guildEditions: [edition], guildTournaments: [{ settings: { language: 'es' } }] }, rule,
    );
    expect(text(await bot.handleInteraction(command('team', 'invite', { player: 'cookiezi' })))).toBe('Solo el capitán puede invitar jugadores.');
    const english = botWith({ guildTournaments: [{ settings: { language: 'en' } }] });
    expect(text(await english.bot.handleInteraction(command('team', 'list', {}, '0', 'es-ES'))))
      .toBe('No active edition is configured for this server.');
  });

  it('answers in the language of the reader when the tournament has none', async () => {
    const reply = (locale: string) => botWith({ guildTournaments: [{ settings: {} }] }).bot.handleInteraction(command('team', 'list', {}, '0', locale));
    expect(text(await reply('es-419'))).toBe('Este servidor no tiene ninguna edición activa.');
    expect(text(await reply('fr'))).toBe('No active edition is configured for this server.');
  });

  it('translates states and shows dates as Discord timestamps', async () => {
    const row = { id: 3, status: 'scheduled', scheduledAt: new Date('2026-11-14T20:00:00Z') };
    const { bot } = botWith({
      guildEditions: [edition], editionMatches: [row], guildTournaments: [{ settings: { language: 'es' } }],
    });
    expect(text(await bot.handleInteraction(command('match', 'list')))).toBe('`3` · programado · <t:1794686400:f>');
  });

  it('fits long lists in one Discord message without pinging anyone', async () => {
    const teams = Array.from({ length: 200 }, (_, index) => ({ seed: index + 1, name: `Team number ${index}` }));
    const { bot } = botWith({ guildEditions: [edition], editionTeams: teams });
    const reply = await bot.handleInteraction(command('team', 'list'));
    expect(text(reply).length).toBeLessThanOrEqual(2000);
    expect(text(reply)).toMatch(/… \(\+\d+\)$/);
    expect(reply).toMatchObject({ data: { allowed_mentions: { parse: [] } } });
  });
});
