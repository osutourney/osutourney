import { describe, expect, it } from 'vitest';
import {
  apiKeyAllowsTournament,
  apiKeyRequiresWrite,
  apiKeyRowToAuth,
  isApiKeyDeniedPath,
  isApiKeyToken,
} from './api-key-auth.js';
import type { ApiKeyRow } from '../domain/index.js';

function row(overrides: Partial<ApiKeyRow> = {}): ApiKeyRow {
  return {
    id: 1,
    user_id: 9,
    name: 'bot',
    guild_id: 'g1',
    accessMode: 'read',
    tournamentIds: null,
    scopes: [],
    lastUsedAt: null,
    expiresAt: null,
    revoked: false,
    createdAt: new Date(0),
    ...overrides,
  };
}

describe('api-key-auth', () => {
  it('detects ot_ tokens and maps active rows', () => {
    expect(isApiKeyToken('ot_abc')).toBe(true);
    expect(isApiKeyToken('eyJ')).toBe(false);
    expect(apiKeyRowToAuth(row({ revoked: true }))).toBeNull();
    expect(apiKeyRowToAuth(row())).toMatchObject({
      kind: 'apiKey',
      guildId: 'g1',
      accessMode: 'read',
      tournamentIds: null,
    });
  });

  it('scopes tournaments and write requirements', () => {
    const auth = apiKeyRowToAuth(row({ tournamentIds: [2, 3], accessMode: 'write' }))!;
    expect(apiKeyAllowsTournament(auth, 2)).toBe(true);
    expect(apiKeyAllowsTournament(auth, 9)).toBe(false);
    expect(apiKeyRequiresWrite('/dashboard/players', 'POST')).toBe(true);
    expect(apiKeyRequiresWrite('/site/search', 'POST')).toBe(false);
    expect(apiKeyRequiresWrite('/site/editions/1', 'GET')).toBe(false);
  });

  it('denies ops billing auth and discord admin paths', () => {
    expect(isApiKeyDeniedPath('/ops/members')).toBe(true);
    expect(isApiKeyDeniedPath('/user/billing/me')).toBe(true);
    expect(isApiKeyDeniedPath('/auth/api-keys')).toBe(true);
    expect(isApiKeyDeniedPath('/discord/guilds/1')).toBe(true);
    expect(isApiKeyDeniedPath('/dashboard/players')).toBe(false);
    expect(isApiKeyDeniedPath('/OPS/members')).toBe(true);
    expect(isApiKeyDeniedPath('/Auth/api-keys')).toBe(true);
    expect(isApiKeyDeniedPath('/Dashboard/Billing')).toBe(true);
  });
});
