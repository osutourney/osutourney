import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiscordGuildService } from '../index.js';
import { StaleCache } from './stale-cache.js';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('StaleCache', () => {
  const setup = () => {
    let at = 0;
    const cache = new StaleCache<number>({
      freshMs: 10, maxAgeMs: 100, now: () => at, invalidates: (error) => (error as Error).message === 'gone',
    });
    return { cache, advance: (ms: number) => { at += ms; } };
  };

  it('loads once for concurrent and fresh reads', async () => {
    const { cache } = setup();
    const load = vi.fn(async () => 1);
    expect(await Promise.all([cache.get('a', load), cache.get('a', load)])).toEqual([1, 1]);
    expect(await cache.get('a', load)).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('answers with the stale value while it refreshes, and waits past the maximum age', async () => {
    const { cache, advance } = setup();
    await cache.get('a', async () => 1);
    advance(50);
    expect(await cache.get('a', async () => 2)).toBe(1);
    await flush();
    expect(await cache.get('a', async () => 3)).toBe(2);
    advance(200);
    expect(await cache.get('a', async () => 4)).toBe(4);
  });

  it('keeps the value when a refresh fails, unless the error proves it wrong', async () => {
    const { cache, advance } = setup();
    await cache.get('a', async () => 1);
    advance(50);
    expect(await cache.get('a', async () => { throw new Error('down'); })).toBe(1);
    await flush();
    expect(await cache.get('a', async () => { throw new Error('gone'); })).toBe(1);
    await flush();
    await expect(cache.get('a', async () => { throw new Error('down'); })).rejects.toThrow('down');
  });
});

describe('DiscordGuildService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks Discord once for the guilds of a token, with a time limit', async () => {
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response('[]'));
    vi.stubGlobal('fetch', fetcher);
    const guilds = new DiscordGuildService('bot');
    await guilds.userGuilds('token-a');
    await guilds.userGuilds('token-a');
    await guilds.userGuilds('token-b');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('remembers that the bot is not in a guild, but not a Discord failure', async () => {
    const answers = [404, 500, 200];
    const fetcher = vi.fn(async () => new Response('{}', { status: answers.shift() ?? 200 }));
    vi.stubGlobal('fetch', fetcher);
    const guilds = new DiscordGuildService('bot');
    expect(await guilds.botInGuild('1')).toBe(false);
    expect(await guilds.botInGuild('1')).toBe(false);
    expect(await guilds.botInGuild('2')).toBe(false);
    expect(await guilds.botInGuild('2')).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
