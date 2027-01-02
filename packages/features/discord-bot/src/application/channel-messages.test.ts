import { describe, expect, it, vi } from 'vitest';
import { createChannelMessages } from './channel-messages.js';

const answer = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe('channel messages', () => {
  it('edits the earlier message and posts again when it was deleted', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(answer(200, { guild_id: '1' }))
      .mockResolvedValueOnce(answer(404))
      .mockResolvedValueOnce(answer(200, { id: '30' }));
    const messages = createChannelMessages('token', request);
    await expect(messages.post({ guildId: '1', channelId: '2', messageId: '3', embeds: [] })).resolves.toBe('30');
    expect(request.mock.calls.map((call) => call[1].method)).toEqual(['GET', 'PATCH', 'POST']);
  });

  it('never posts in another server', async () => {
    const messages = createChannelMessages('token', vi.fn().mockResolvedValue(answer(200, { guild_id: '9' })));
    const error = await messages.post({ guildId: '1', channelId: '2', embeds: [] }).catch((caught) => caught);
    expect(messages.refusal(error)).toBe('403');
  });

  it('reads the display name and avatar, or nothing', async () => {
    const request = vi.fn().mockResolvedValueOnce(answer(200, { id: '5', username: 'u', global_name: 'Shown', avatar: 'h' }))
      .mockResolvedValueOnce(answer(500));
    const messages = createChannelMessages('profile-token', request);
    await expect(messages.profile('5')).resolves.toEqual({
      name: 'Shown', avatarUrl: 'https://cdn.discordapp.com/avatars/5/h.png?size=128',
    });
    await expect(messages.profile('6')).resolves.toBeNull();
  });
});

describe('who a channel message can ping', () => {
  it('drops the everyone role and every kind of blanket mention', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(answer(200, { guild_id: '1' }))
      .mockResolvedValueOnce(answer(200, { id: '30' }))
      .mockResolvedValueOnce(answer(200, { guild_id: '1' }))
      .mockResolvedValueOnce(answer(200, { id: '31' }));
    const messages = createChannelMessages('token', request);
    await messages.post({ guildId: '1', channelId: '2', embeds: [], allowed_mentions: { parse: [], roles: ['1', '7'] } });
    await messages.post({ guildId: '1', channelId: '2', content: '@everyone @here', embeds: [] });
    const sent = [1, 3].map((at) => JSON.parse(request.mock.calls[at]![1].body).allowed_mentions);
    expect(sent).toEqual([{ parse: [], roles: ['7'] }, { parse: [] }]);
  });
});
