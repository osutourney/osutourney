import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientCredentialsOsuMatchFetcher, createOsuMatchFetcher } from './osu-match-fetcher.js';

describe('createOsuMatchFetcher', () => {
  it('returns undefined without credentials', () => {
    expect(createOsuMatchFetcher({ OSU_CLIENT_ID: '', OSU_CLIENT_SECRET: '' })).toBeUndefined();
    expect(createOsuMatchFetcher({})).toBeUndefined();
  });

  it('returns a fetcher when credentials are set', () => {
    expect(createOsuMatchFetcher({
      OSU_CLIENT_ID: 'id',
      OSU_CLIENT_SECRET: 'secret',
    })).toBeInstanceOf(ClientCredentialsOsuMatchFetcher);
  });
});

describe('ClientCredentialsOsuMatchFetcher', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('caches client_credentials token and fetches match JSON', async () => {
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/oauth/token')) {
        return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
      }
      if (url.includes('/api/v2/matches/42')) {
        expect(init?.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer tok' }));
        return new Response(JSON.stringify({ match: { id: 42 }, events: [] }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });
    const fetcher = new ClientCredentialsOsuMatchFetcher('id', 'secret', fetchMock as unknown as typeof fetch);
    await expect(fetcher.getMatch('42')).resolves.toEqual({ match: { id: 42 }, events: [] });
    await expect(fetcher.getMatch('42')).resolves.toEqual({ match: { id: 42 }, events: [] });
    const tokenCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/oauth/token'));
    expect(tokenCalls).toHaveLength(1);
  });

  it('throws on match API errors', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      if (String(input).includes('/oauth/token')) {
        return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
      }
      return new Response('nope', { status: 403 });
    });
    const fetcher = new ClientCredentialsOsuMatchFetcher('id', 'secret', fetchMock as unknown as typeof fetch);
    await expect(fetcher.getMatch('9')).rejects.toThrow(/osu match fetch failed \(403\)/);
  });
});
