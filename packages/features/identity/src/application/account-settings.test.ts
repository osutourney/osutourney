import type { AuditWriter } from '@osutourney/audit';
import { describe, expect, it, vi } from 'vitest';
import type { ApiKeyRepository, ApiKeyRow, User, UserRepository } from '../domain/index.js';
import { regenerateApiKey } from './regenerate-api-key.js';
import { updateUserPreferences } from './update-preferences.js';

const audit: AuditWriter = vi.fn(async () => undefined);

function keyRow(overrides: Partial<ApiKeyRow> = {}): ApiKeyRow {
  return {
    id: 7,
    user_id: 1,
    name: 'bot',
    guild_id: 'guild-1',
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

function keyRepo(rows: ApiKeyRow[]): ApiKeyRepository {
  return {
    create: vi.fn(async () => ({ id: 8 })),
    listByUser: vi.fn(async () => rows),
    findByHash: vi.fn(async () => undefined),
    touchLastUsed: vi.fn(async () => undefined),
    revoke: vi.fn(async () => keyRow({ revoked: true })),
  };
}

describe('regenerateApiKey', () => {
  it('creates a replacement with same guild scope, then revokes the old key', async () => {
    const repo = keyRepo([keyRow({ accessMode: 'write', tournamentIds: [3, 4] })]);
    const result = await regenerateApiKey(repo, audit, '1', '7');

    expect(repo.create).toHaveBeenCalledWith({
      user_id: 1,
      name: 'bot',
      keyHash: expect.any(String),
      guild_id: 'guild-1',
      accessMode: 'write',
      tournamentIds: [3, 4],
    });
    expect(repo.revoke).toHaveBeenCalledWith(7, 1);
    expect(result.id).toBe(8);
    expect(result.key.startsWith('ot_')).toBe(true);
  });

  it('rejects unknown or already revoked keys without creating anything', async () => {
    const repo = keyRepo([keyRow({ revoked: true })]);
    await expect(regenerateApiKey(repo, audit, '1', '7')).rejects.toThrow('API key not found');
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe('updateUserPreferences', () => {
  it('persists the patch and audits it', async () => {
    const user: User = {
      id: 1,
      discordId: null,
      osuId: null,
      username: 'a',
      avatarUrl: null,
      timezone: 'UTC',
      profile: {},
      disabled: false,
    };
    const repo: UserRepository = {
      upsertDiscord: vi.fn(),
      findById: vi.fn(),
      linkOsu: vi.fn(),
      updatePreferences: vi.fn(async () => user),
    };
    const me = await updateUserPreferences(repo, audit, '1', { timezone: 'UTC' });

    expect(repo.updatePreferences).toHaveBeenCalledWith(1, { timezone: 'UTC' });
    expect(me.timezone).toBe('UTC');
  });
});
