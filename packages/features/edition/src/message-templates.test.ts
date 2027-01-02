import { describe, expect, it, vi } from 'vitest';
import { publishTestMessage, requestTestMessage, saveMessageTemplate } from './application/message-templates.js';
import type { EditionRepository } from './domain/index.js';

const repository = () => {
  const edition = {
    id: 2, tournament_id: 4, name: 'E', shortName: null, status: 'active',
    settings: { messageTemplates: { lifecycle: { title: 'Old' }, team_invite: { enabled: false } } } as Record<string, unknown>,
  };
  return {
    get: vi.fn(async () => ({ edition, tournament: {} })),
    getTournamentBrandSource: vi.fn(async () => ({ settings: { language: 'en' } })),
    mergeSettings: vi.fn(async (_id: number, values: Record<string, unknown>) => {
      edition.settings = { ...edition.settings, ...values };
      return edition;
    }),
  } as unknown as EditionRepository;
};

describe('message templates', () => {
  it('saves one template, restores another and audits', async () => {
    const repo = repository();
    const audit = vi.fn(async () => undefined);
    const saved = await saveMessageTemplate(repo, audit, 2, { type: 'lifecycle', template: null });
    expect(saved.templates).toEqual({ team_invite: { enabled: false } });
    expect(saved.language).toBe('en');
    await saveMessageTemplate(repo, audit, 2, { type: 'match_ping', template: { title: 'New' } });
    expect(repo.mergeSettings).toHaveBeenLastCalledWith(2, {
      messageTemplates: { team_invite: { enabled: false }, match_ping: { title: 'New' } },
    });
    expect(audit).toHaveBeenCalled();
  });
});

describe('test message', () => {
  const channels = [{ key: 'results', enabled: true, discordChannelId: '55' }];
  const repo = {
    get: async () => ({ edition: { id: 2, tournament_id: 4, name: 'E', status: 'active', settings: { discordSetup: { channels } } } }),
    getTournamentBrandSource: async () => ({ settings: { language: 'en' } }),
  } as unknown as EditionRepository;

  it('only queues for a channel of the setup', async () => {
    const enqueue = vi.fn(async () => undefined);
    const audit = vi.fn(async () => undefined);
    await expect(requestTestMessage(repo, audit, enqueue, 2, { type: 'lifecycle', template: {}, channel: 'streams' }))
      .rejects.toThrow();
    expect(enqueue).not.toHaveBeenCalled();
    await requestTestMessage(repo, audit, enqueue, 2, { type: 'lifecycle', template: {}, channel: 'results' });
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('posts made-up data without pinging anyone', async () => {
    const post = vi.fn(async (_message) => undefined);
    await publishTestMessage(repo, { guildId: async () => '77', post }, {
      editionId: 2, type: 'match_ping', channel: 'results', template: { content: '<@&1> {{players}}', title: '{{matchup}}' },
    });
    expect(post.mock.calls[0]![0]).toMatchObject({ channelId: '55', allowed_mentions: { parse: [] } });
    expect(post.mock.calls[0]![0].allowed_mentions).not.toHaveProperty('roles');
  });
});
