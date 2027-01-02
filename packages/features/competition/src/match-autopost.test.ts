import { describe, expect, it, vi } from 'vitest';
import { sweepMatchPosts } from './application/match-autopost.js';
import type { AnnouncementData, AutopostPorts } from './domain/match-announcement.js';

const now = new Date('2027-01-02T04:10:00Z');
const channels = [['results', '55'], ['streams', '66'], ['announcements', '88']]
  .map(([key, discordChannelId]) => ({ key, enabled: true, discordChannelId }));

/** A match whose stored result keeps what the sweep saves, as the database would. */
function world(over: Partial<AnnouncementData['match']> = {}, rest: Partial<AnnouncementData> = {}) {
  const data: AnnouncementData = {
    match: {
      id: 9, edition_id: 2, status: 'scheduled', bestOf: 3, winner_team_id: null, home_team_id: 1, away_team_id: 2,
      scheduledAt: now, endedAt: null, result: { streamUrls: ['https://twitch.tv/x'] }, ...over,
    },
    lobby: null,
    edition: { id: 2, name: '2026', shortName: 'SH2', status: 'active', settings: { discordSetup: { channels } } },
    tournament: { id: 4, name: 'Cup', shortName: 'C', logoUrl: null, settings: { language: 'en' } },
    guildId: '77', roundName: 'Final', nodeIndex: 1, home: 'Red', away: 'Blue',
    games: [{ index: 0, team_id: 1, score: 900, slot: 'NM1', beatmap_id: 1 }],
    pool: [], staff: [], playerDiscordIds: [], topScore: null, bracket: null, ...rest,
  };
  const ports: AutopostPorts = {
    recentMatches: async () => [9],
    read: async () => data,
    profile: async () => null,
    botProfile: async () => null,
    saveState: async (_id, slot, state) => {
      data.match.result = { ...(data.match.result as object), [`announcement_${slot}`]: state };
    },
  };
  let count = 0;
  const discord = { post: vi.fn(async (_message: { messageId?: string; channelId: string }) => _message.messageId ?? String(++count)), refusal: () => null };
  return { data, ports, discord, sweep: () => sweepMatchPosts(ports, discord, 'https://s.test', now) };
}

describe('what the bot posts about matches', () => {
  it('keeps one card, edits it only on change and ends it as the result', async () => {
    const { data, discord, sweep } = world();
    await sweep();
    // The card and the stream going live, each once.
    expect(discord.post.mock.calls.map(([message]) => message.channelId)).toEqual(['55', '66']);
    await sweep();
    expect(discord.post).toHaveBeenCalledTimes(2);

    data.games.push({ index: 1, team_id: 1, score: 800, slot: 'HD1', beatmap_id: 2 });
    await sweep();
    expect(discord.post.mock.calls[2]![0]).toMatchObject({ channelId: '55', messageId: '1' });

    data.match.status = 'completed';
    data.match.endedAt = now;
    await sweep();
    expect(discord.post.mock.calls[3]![0]).toMatchObject({ channelId: '55', messageId: '1' });
    await sweep();
    expect(discord.post).toHaveBeenCalledTimes(4);
  });

  it('announces a champion once, and nothing for an old or unplayed match', async () => {
    const champion = world(
      { status: 'completed', winner_team_id: 1, endedAt: now }, { bracket: { final: true, nextStage: null } },
    );
    await champion.sweep();
    await champion.sweep();
    expect(champion.discord.post).toHaveBeenCalledTimes(1);

    const old = world(
      { status: 'completed', winner_team_id: 1, endedAt: new Date('2027-01-01T00:00:00Z') },
      { bracket: { final: true, nextStage: null } },
    );
    await old.sweep();
    const unplayed = world({}, { games: [] });
    await unplayed.sweep();
    expect(old.discord.post).not.toHaveBeenCalled();
    expect(unplayed.discord.post).not.toHaveBeenCalled();
  });
});
