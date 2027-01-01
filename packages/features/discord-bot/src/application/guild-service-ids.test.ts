import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiscordGuildService } from './guild-service.js';

describe('DiscordGuildService ids', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('never sends a request whose id could change the path', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const guild = new DiscordGuildService('token');

    await expect(guild.deleteRole('1', '../../../channels/999')).resolves.toBe(false);
    await expect(guild.addMemberRole('1', '2', '../../../../3/bans/4')).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});
