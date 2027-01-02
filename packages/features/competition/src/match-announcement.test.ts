import { describe, expect, it, vi } from 'vitest';
import {
  getMatchAnnouncements, publishMatchAnnouncement, requestMatchAnnouncement,
} from './application/match-announcement.js';
import type { AnnouncementData, AnnouncementPorts } from './domain/match-announcement.js';

const channel = { discordSetup: { channels: [{ key: 'results', enabled: true, discordChannelId: '55' }, { key: 'match_pings', enabled: true, discordChannelId: '66' }] } };

const data = (over: Partial<AnnouncementData> = {}, result: Record<string, unknown> = {}): AnnouncementData => ({
  match: {
    id: 9, edition_id: 2, status: 'completed', bestOf: 3, winner_team_id: 1, home_team_id: 1, away_team_id: 2,
    endedAt: new Date('2027-01-02T04:00:00Z'),
    scheduledAt: new Date('2027-01-02T03:04:05Z'), result: { home_score: 2, away_score: 0, streamUrls: ['https://twitch.tv/x'], ...result },
  },
  lobby: { externalId: '123', settings: {}, scheduledAt: null },
  edition: { id: 2, name: '2026', shortName: 'SH2', status: 'active', settings: channel },
  tournament: { id: 4, name: 'Cup', shortName: 'C', logoUrl: null, settings: { language: 'en' } },
  guildId: '77',
  roundName: 'RO64',
  nodeIndex: 8,
  home: 'Red',
  away: 'Blue',
  games: [
    { index: 0, team_id: 1, score: 900, slot: 'NM1', beatmap_id: 1 },
    { index: 0, team_id: 2, score: 500, slot: 'NM1', beatmap_id: 1 },
  ],
  pool: [],
  staff: [
    { role: 'referee', user: { id: 1, username: 'osu-ref', avatarUrl: 'https://a.test/o.png', discordId: '10' } },
    { role: 'caster', user: { id: 2, username: 'osu-cas', avatarUrl: null, discordId: null } },
  ],
  playerDiscordIds: ['501', '502'],
  topScore: null,
  bracket: null,
  ...over,
});

const ports = (value: AnnouncementData): AnnouncementPorts => ({
  read: vi.fn(async () => value),
  profile: vi.fn(async () => ({ name: 'Discord Ref', avatarUrl: 'https://cdn.test/r.png' })),
  botProfile: vi.fn(async () => ({ name: 'OsuTourney', avatarUrl: 'https://cdn.test/bot.png' })),
  saveState: vi.fn(async () => undefined),
});

const discord = () => ({ post: vi.fn(async () => '999'), refusal: vi.fn((): string | null => null) });

describe('match announcement', () => {
  it('draws the text with Discord names and osu! ones as fallback', async () => {
    const [view, ping, stream] = await getMatchAnnouncements(ports(data()), 9, { siteUrl: 'https://s.test/', botConfigured: true });
    expect(view!.blocked).toBeNull();
    expect(ping!.text).toContain('<@501> <@502>');
    expect(stream!.blocked).toBe('no_channel');
    expect(view!.text).toContain('### [SH2 RO64 - Match 8](<https://s.test/en/tournaments/4/editions/2/matches/9>)');
    expect(view!.text).toContain('Caster: osu-cas\nReferee: Discord Ref');
    expect(view!.text).toContain('https://twitch.tv/x');
  });

  it('says why the bot cannot post', async () => {
    const noChannel = data({ edition: { id: 2, name: 'E', shortName: null, status: 'active', settings: {} } });
    const options = { siteUrl: 'https://s.test', botConfigured: true };
    expect((await getMatchAnnouncements(ports(noChannel), 9, options))[0]!.blocked).toBe('no_channel');
    const effects = { audit: vi.fn(async () => undefined), enqueue: vi.fn(async () => undefined) };
    await expect(requestMatchAnnouncement(ports(noChannel), effects, 9, 'match_results', { botConfigured: true })).rejects.toThrow();
    expect(effects.enqueue).not.toHaveBeenCalled();
  });

  it('queues and audits a request', async () => {
    const used = ports(data());
    const effects = { audit: vi.fn(async () => undefined), enqueue: vi.fn(async () => undefined) };
    await requestMatchAnnouncement(used, effects, 9, 'match_results', { botConfigured: true, actorId: '1' });
    expect(used.saveState).toHaveBeenCalledWith(9, 'match_results', expect.objectContaining({ status: 'queued' }));
    expect(effects.enqueue).toHaveBeenCalledWith(9, 'match_results');
    expect(effects.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'match.announcement_requested' }));
  });

  it('edits the message already posted in the same channel', async () => {
    const used = ports(data({}, { announcement_match_results: { status: 'queued', channelId: '55', messageId: '111' } }));
    const bot = discord();
    await publishMatchAnnouncement(used, bot, 9, 'match_results', 'https://s.test');
    expect(bot.post).toHaveBeenCalledWith(expect.objectContaining({ channelId: '55', messageId: '111' }));
    expect(used.saveState).toHaveBeenCalledWith(9, 'match_results', expect.objectContaining({ status: 'sent', messageId: '999' }));
  });

  it('records a refusal without retrying and retries the rest', async () => {
    const bot = discord();
    bot.post.mockRejectedValue(new Error('discord_api_error:403'));
    bot.refusal.mockReturnValue('403');
    const used = ports(data());
    await publishMatchAnnouncement(used, bot, 9, 'match_results', 'https://s.test');
    expect(used.saveState).toHaveBeenCalledWith(9, 'match_results', expect.objectContaining({ status: 'failed', error: '403' }));
    bot.refusal.mockReturnValue(null);
    await expect(publishMatchAnnouncement(used, bot, 9, 'match_results', 'https://s.test')).rejects.toThrow();
  });

  it('pings only the players, only in the reminder, and refuses a double send', async () => {
    const bot = discord();
    await publishMatchAnnouncement(ports(data()), bot, 9, 'match_ping', 'https://s.test');
    expect(bot.post).toHaveBeenCalledWith(expect.objectContaining({
      channelId: '66', content: '<@501> <@502>', allowed_mentions: { parse: [], users: ['501', '502'] },
    }));
    const recent = data({}, { announcement_match_ping: { status: 'sent', requestedAt: new Date().toISOString() } });
    const effects = { audit: vi.fn(async () => undefined), enqueue: vi.fn(async () => undefined) };
    await expect(requestMatchAnnouncement(ports(recent), effects, 9, 'match_ping', { botConfigured: true }))
      .rejects.toThrow('wait');
  });
});
