import { describe, expect, it, vi } from 'vitest';
import type { ClientTokenRepository, ClientTokenRow } from '../domain/index.js';
import {
  clientTokenAllowsOrigin,
  clientTokenAllowsTournament,
  clientTokenRowToAuth,
  extractClientTokenFromRequest,
  hashClientToken,
  isClientToken,
  isClientTokenAllowed,
  resolveClientTokenAuth,
} from './client-token-auth.js';
import { createClientToken, revokeClientToken } from './client-tokens.js';

function row(overrides: Partial<ClientTokenRow> = {}): ClientTokenRow {
  return {
    id: 7,
    name: 'miliastry',
    prefixHint: 'otc_abcd',
    tournamentIds: null,
    allowedOrigins: null,
    created_by: 1,
    lastUsedAt: null,
    expiresAt: null,
    revoked: false,
    createdAt: new Date(0),
    ...overrides,
  };
}

function repo(found?: ClientTokenRow): ClientTokenRepository {
  return {
    create: vi.fn(async (input) => row({ name: input.name, prefixHint: input.prefixHint, tournamentIds: input.tournamentIds })),
    list: vi.fn(async () => []),
    findByHash: vi.fn(async () => found),
    touchLastUsed: vi.fn(async () => undefined),
    revoke: vi.fn(async () => (found ? { ...found, revoked: true } : undefined)),
  };
}

describe('client-token-auth', () => {
  it('detects otc_ tokens and never confuses them with ot_ API keys', () => {
    expect(isClientToken('otc_abc')).toBe(true);
    expect(isClientToken('ot_abc')).toBe(false);
    expect(isClientToken(undefined)).toBe(false);
  });

  it('extracts from X-Client-Token or Bearer, never from cookies', () => {
    expect(extractClientTokenFromRequest({ headers: { 'x-client-token': ' otc_a ' } })).toBe('otc_a');
    expect(extractClientTokenFromRequest({ headers: { authorization: 'Bearer otc_b' } })).toBe('otc_b');
    expect(extractClientTokenFromRequest({ headers: { authorization: 'Bearer ot_c' } })).toBeUndefined();
    expect(extractClientTokenFromRequest({ cookies: { auth_access_token: 'otc_d' } })).toBeUndefined();
  });

  it('rejects revoked and expired rows', () => {
    expect(clientTokenRowToAuth(row())).toMatchObject({ kind: 'client', tokenId: 7 });
    expect(clientTokenRowToAuth(row({ revoked: true }))).toBeNull();
    expect(clientTokenRowToAuth(row({ expiresAt: new Date(1000) }), 2000)).toBeNull();
  });

  it('allows only public reads on /site and /bbx', () => {
    expect(isClientTokenAllowed('/site/editions/1', 'GET')).toBe(true);
    expect(isClientTokenAllowed('/bbx/editions/1/context?view=home', 'GET')).toBe(true);
    expect(isClientTokenAllowed('/site/tournament-cards', 'POST')).toBe(true);
    expect(isClientTokenAllowed('/bbx/editions/1/context', 'POST')).toBe(false);
    expect(isClientTokenAllowed('/site/editions/1', 'DELETE')).toBe(false);
    expect(isClientTokenAllowed('/dashboard/editions/1', 'GET')).toBe(false);
    expect(isClientTokenAllowed('/ops/client-tokens', 'GET')).toBe(false);
    expect(isClientTokenAllowed('/sitemap', 'GET')).toBe(false);
  });

  it('scopes tournaments and origins', () => {
    const open = clientTokenRowToAuth(row())!;
    const scoped = clientTokenRowToAuth(row({ tournamentIds: [3], allowedOrigins: ['https://a.app'] }))!;
    expect(clientTokenAllowsTournament(open, 99)).toBe(true);
    expect(clientTokenAllowsTournament(scoped, 3)).toBe(true);
    expect(clientTokenAllowsTournament(scoped, 4)).toBe(false);
    expect(clientTokenAllowsTournament(scoped, 'x')).toBe(false);
    expect(clientTokenAllowsOrigin(open, 'https://b.app')).toBe(true);
    expect(clientTokenAllowsOrigin(scoped, 'https://a.app')).toBe(true);
    expect(clientTokenAllowsOrigin(scoped, 'https://b.app')).toBe(false);
    expect(clientTokenAllowsOrigin(scoped, undefined)).toBe(true);
  });

  it('resolves by hash and touches last use', async () => {
    const r = repo(row());
    await expect(resolveClientTokenAuth(r, 'otc_secret')).resolves.toMatchObject({ tokenId: 7 });
    expect(r.findByHash).toHaveBeenCalledWith(hashClientToken('otc_secret'));
    expect(r.touchLastUsed).toHaveBeenCalledWith(7);
    await expect(resolveClientTokenAuth(repo(undefined), 'otc_secret')).resolves.toBeNull();
    await expect(resolveClientTokenAuth(repo(row()), 'ot_secret')).resolves.toBeNull();
  });
});

describe('client-tokens use cases', () => {
  it('creates a token, stores only its hash and audits', async () => {
    const r = repo();
    const audit = vi.fn(async () => undefined);
    const { token } = await createClientToken(r, audit, '1', {
      name: ' Miliastry ', tournamentIds: [3], allowedOrigins: null, expiresAt: null,
    });
    expect(token.startsWith('otc_')).toBe(true);
    expect(r.create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Miliastry',
      tokenHash: hashClientToken(token),
      prefixHint: token.slice(0, 8),
      created_by: 1,
    }));
    expect(JSON.stringify(audit.mock.calls)).not.toContain(token);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'identity.client-token.create' }));
  });

  it('refuses past expirations and unknown ids', async () => {
    const audit = vi.fn(async () => undefined);
    await expect(createClientToken(repo(), audit, '1', {
      name: 'x', tournamentIds: null, allowedOrigins: null, expiresAt: new Date(0),
    })).rejects.toThrow('expires_at');
    await expect(revokeClientToken(repo(undefined), audit, '1', '5')).rejects.toThrow('not found');
    await expect(revokeClientToken(repo(row()), audit, '1', '7')).resolves.toMatchObject({ revoked: true });
  });
});
