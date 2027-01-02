import { describe, expect, it, vi } from 'vitest';
import type { CommunitySources } from '../../domain/sources.js';
import { localMoment, sendWeeklyDigests, type DigestPorts } from './weekly-digest.js';

const monday = new Date('2027-01-04T18:00:00Z');
const settings = (template?: object) => ({
  timezone: 'America/Mexico_City',
  discordSetup: { channels: [{ key: 'announcements', enabled: true, discordChannelId: '88' }] },
  messageTemplates: template ? { weekly_digest: template } : {},
});

function world(template?: object) {
  const edition = {
    id: 2, name: 'E', shortName: 'SH2', status: 'active', settings: settings(template),
    tournament: { settings: { language: 'en' } }, guildId: '77', url: 'https://s.test',
  };
  const sources = {
    matchIdsOfEdition: async () => [],
    editions: async () => [{ ...edition, tournament_id: 4 }],
    tournaments: async () => [{ id: 4, name: 'Cup', settings: {}, active: true }],
  } as unknown as CommunitySources;
  const store = { events: { ofEdition: async () => [{
    id: 1, edition_id: 2, published: true, status: 'scheduled', title: 'Showmatch',
    startsAt: new Date('2027-01-06T00:00:00Z'), endsAt: null,
  }] } } as unknown as Parameters<typeof sendWeeklyDigests>[0];
  const claimed = new Set<string>();
  const ports: DigestPorts = {
    editions: async () => [edition],
    wasSent: async (key) => claimed.has(key),
    claim: async (key) => (claimed.has(key) ? false : Boolean(claimed.add(key))),
    post: vi.fn(async (_message) => undefined),
  };
  return { ports, send: (now = monday) => sendWeeklyDigests(store, sources, ports, now) };
}

describe('weekly digest', () => {
  it('is off until the host turns it on', async () => {
    const { ports, send } = world();
    await send();
    expect(ports.post).not.toHaveBeenCalled();
  });

  it('goes out once, on its day and hour in the timezone of the edition', async () => {
    const { ports, send } = world({ enabled: true, schedule: { weekday: 1, hour: 12 } });
    await send(new Date('2027-01-04T17:00:00Z'));
    expect(ports.post).not.toHaveBeenCalled();
    await send();
    await send();
    expect(ports.post).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(ports.post).mock.calls[0])).toContain('Showmatch');
  });

  it('falls back to UTC for an unknown timezone', () => {
    expect(localMoment(monday, 'Nowhere/City')).toEqual({ weekday: 1, hour: 18, date: '2027-01-04' });
  });
});
