import { describe, expect, it, vi } from 'vitest';
import { announceMappoolRelease, type ReleasePorts } from './application/release-announcement.js';

describe('mappool release', () => {
  it('lists the maps by slot once, and never an unpublished pool', async () => {
    const done = new Set<string>();
    const pool = {
      name: 'QF', published: false, links: { showcaseUrls: ['https://youtu.be/x'] },
      maps: [{ slot: 'NM1', artist: 'A', title: 'B', difficulty: 'C', osuBeatmapId: 7 }],
      edition: {
        name: 'E', status: 'active',
        settings: { discordSetup: { channels: [{ key: 'announcements', enabled: true, discordChannelId: '88' }] } },
      },
      tournament: { settings: { language: 'en' } }, guildId: '77',
    };
    const ports: ReleasePorts = {
      read: async () => pool,
      wasAnnounced: async (key) => done.has(key),
      markAnnounced: async (key) => done.add(key),
      post: vi.fn(async (_message) => undefined),
    };
    await announceMappoolRelease(ports, 3);
    expect(ports.post).not.toHaveBeenCalled();
    pool.published = true;
    await announceMappoolRelease(ports, 3);
    await announceMappoolRelease(ports, 3);
    expect(ports.post).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(ports.post).mock.calls[0])).toContain('https://osu.ppy.sh/b/7');
  });
});
