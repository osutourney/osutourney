import { withoutEditionSecrets } from '@osutourney/contracts/edition-settings';
import type { AuditWriter } from '@osutourney/audit';
import { DomainError } from '@osutourney/domain-kit';
import type { EditionRepository } from '../domain/index.js';
import type { EditionSettingsPatch } from '@osutourney/contracts/stored-edition-settings';

export const auditResult = async (
  audit: AuditWriter, action: string, entityType: string, result: unknown, actor_id?: string, metadata?: Record<string, unknown>,
) => {
  const entityId = typeof result === 'object' && result && 'id' in result ? String(result.id) : undefined;
  await audit({ actor_id, action, entityType, entityId, after: result, metadata });
  return result;
};

/** Saves some keys of the settings without touching the ones another request may be writing. */
export async function mergeEditionSettings(
  repo: EditionRepository, audit: AuditWriter, id: number, values: EditionSettingsPatch, actor_id?: string,
) {
  const updated = withoutEditionSecrets(await repo.mergeSettings(id, values));
  return auditResult(audit, 'edition.update', 'edition', updated, actor_id, { edition_id: id });
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function asObject(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {};
}
