import type { AuditWriter } from '@osutourney/audit';
import { parseUserId } from '@osutourney/contracts/ids';
import type { UserPreferencesPatch, UserRepository } from '../domain/index.js';
import { projectAuthMe } from './provider-identity.js';
import { DomainError } from '@osutourney/domain-kit';

export async function updateUserPreferences(
  repo: UserRepository, audit: AuditWriter, userId: string, patch: UserPreferencesPatch,
) {
  const uid = parseUserId(userId);
  if (!uid) throw DomainError.notFound('User not found');
  const user = await repo.updatePreferences(uid, patch);
  if (!user) throw DomainError.notFound('User not found');
  await audit({
    actor_id: userId,
    action: 'identity.preferences.update',
    entityType: 'user',
    entityId: userId,
    after: patch,
  });
  return projectAuthMe(user);
}
