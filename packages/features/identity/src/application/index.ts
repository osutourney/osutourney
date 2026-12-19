import { createHash, randomBytes } from 'node:crypto';
import type { AuditWriter } from '@osutourney/audit';
import { parseEntityId, parseUserId } from '@osutourney/contracts';
import type { ApiKeyRepository, DiscordUserInput, UserRepository } from '../domain/index.js';
import { projectAuthMe } from './provider-identity.js';
import { redactUserForAudit } from './token-crypto.js';
import { DomainError } from '@osutourney/domain-kit';

export async function registerOrUpsertDiscordUser(
  repo: UserRepository, audit: AuditWriter, input: DiscordUserInput,
) {
  const user = await repo.upsertDiscord(input);
  await audit({
    actor_id: String(user.id),
    action: 'identity.discord.upsert',
    entityType: 'user',
    entityId: String(user.id),
    after: redactUserForAudit(user),
  });
  return user;
}

export async function linkOsuAccount(
  repo: UserRepository,
  audit: AuditWriter,
  userId: string,
  osuId: string,
  input?: { username?: string; avatarUrl?: string | null; tokens?: Record<string, unknown> },
) {
  const uid = parseUserId(userId);
  if (!uid) throw DomainError.notFound('User not found');
  const user = await repo.linkOsu(uid, osuId, input);
  if (!user) throw DomainError.notFound('User not found');
  await audit({ actor_id: userId, action: 'identity.osu.link', entityType: 'user', entityId: userId, after: { osuId } });
  return user;
}

export type CreateApiKeyInput = {
  name: string;
  guild_id: string;
  accessMode: 'read' | 'write';
  /** `null` = every tournament in the guild. */
  tournamentIds: number[] | null;
};

export async function createApiKey(
  repo: ApiKeyRepository,
  audit: AuditWriter,
  userId: string,
  input: CreateApiKeyInput,
) {
  const key = `ot_${randomBytes(24).toString('base64url')}`;
  const keyHash = createHash('sha256').update(key).digest('hex');
  const uid = parseUserId(userId);
  if (!uid) throw DomainError.notFound('User not found');
  const guild_id = input.guild_id.trim();
  if (!guild_id) throw DomainError.invalid('guild_id is required');
  const saved = await repo.create({
    user_id: uid,
    name: input.name,
    keyHash,
    guild_id,
    accessMode: input.accessMode,
    tournamentIds: input.tournamentIds,
  });
  await audit({
    actor_id: userId,
    action: 'identity.api-key.create',
    entityType: 'api_key',
    entityId: String(saved.id),
    after: {
      name: input.name,
      guild_id,
      access_mode: input.accessMode,
      tournament_ids: input.tournamentIds,
    },
  });
  return { ...saved, key };
}

export async function listApiKeys(repo: ApiKeyRepository, userId: string) {
  const uid = parseUserId(userId);
  if (!uid) throw DomainError.notFound('User not found');
  return repo.listByUser(uid);
}

export async function revokeApiKey(
  repo: ApiKeyRepository, audit: AuditWriter, userId: string, id: string,
) {
  const uid = parseUserId(userId);
  const keyId = parseEntityId(id);
  if (!uid || keyId == null) throw DomainError.notFound('API key not found');
  const row = await repo.revoke(keyId, uid);
  if (!row) throw DomainError.notFound('API key not found');
  await audit({
    actor_id: userId,
    action: 'identity.api-key.revoke',
    entityType: 'api_key',
    entityId: String(keyId),
    after: row,
  });
  return row;
}

export async function getMe(repo: UserRepository, userId: string) {
  const uid = parseUserId(userId);
  if (!uid) throw DomainError.notFound('User not found');
  const user = await repo.findById(uid);
  if (!user) throw DomainError.notFound('User not found');
  return projectAuthMe(user);
}

export * from './api-key-auth.js';
export * from './csrf.js';
export * from './http-auth.js';
export * from './jwt.js';
export * from './oauth-state.js';
export * from './oauth.js';
export * from './provider-identity.js';
export * from './refresh-denylist.js';
export * from './regenerate-api-key.js';
export * from './update-preferences.js';
export * from './token-crypto.js';
