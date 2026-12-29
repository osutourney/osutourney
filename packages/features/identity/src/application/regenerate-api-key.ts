import { createHash, randomBytes } from 'node:crypto';
import type { AuditWriter } from '@osutourney/audit';
import { parseEntityId, parseUserId } from '@osutourney/contracts/ids';
import type { ApiKeyRepository } from '../domain/index.js';
import { DomainError } from '@osutourney/domain-kit';

/**
 * Replaces an active key with a new secret keeping guild scope and access mode.
 * The new key is created first so a failure never leaves the user without access.
 */
export async function regenerateApiKey(
  repo: ApiKeyRepository, audit: AuditWriter, userId: string, id: string,
) {
  const uid = parseUserId(userId);
  const keyId = parseEntityId(id);
  if (!uid || keyId == null) throw DomainError.notFound('API key not found');
  const current = (await repo.listByUser(uid)).find((row) => row.id === keyId && !row.revoked);
  if (!current) throw DomainError.notFound('API key not found');
  if (!current.guild_id) throw DomainError.notFound('API key not found');

  const key = `ot_${randomBytes(24).toString('base64url')}`;
  const keyHash = createHash('sha256').update(key).digest('hex');
  const saved = await repo.create({
    user_id: uid,
    name: current.name,
    keyHash,
    guild_id: current.guild_id,
    accessMode: current.accessMode,
    tournamentIds: current.tournamentIds,
  });
  await repo.revoke(keyId, uid);
  await audit({
    actor_id: userId,
    action: 'identity.api-key.regenerate',
    entityType: 'api_key',
    entityId: String(saved.id),
    before: { id: keyId },
    after: {
      name: current.name,
      guild_id: current.guild_id,
      access_mode: current.accessMode,
      tournament_ids: current.tournamentIds,
    },
  });
  return { ...saved, key };
}
