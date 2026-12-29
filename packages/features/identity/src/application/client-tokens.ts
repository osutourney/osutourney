import { randomBytes } from 'node:crypto';
import type { AuditWriter } from '@osutourney/audit';
import { parseEntityId, parseUserId } from '@osutourney/contracts/ids';
import { DomainError } from '@osutourney/domain-kit';
import type { ClientTokenRepository } from '../domain/index.js';
import { CLIENT_TOKEN_PREFIX, hashClientToken } from './client-token-auth.js';

export type CreateClientTokenInput = {
  name: string;
  /** `null` = every public tournament. Ids are validated by the caller. */
  tournamentIds: number[] | null;
  allowedOrigins: string[] | null;
  expiresAt: Date | null;
};

/** Mints a client token. The secret is returned once and only its hash is stored. */
export async function createClientToken(
  repo: ClientTokenRepository,
  audit: AuditWriter,
  actorId: string,
  input: CreateClientTokenInput,
) {
  const name = input.name.trim();
  if (!name) throw DomainError.invalid('name is required');
  if (input.expiresAt && input.expiresAt.getTime() <= Date.now()) {
    throw DomainError.invalid('expires_at must be in the future');
  }
  const token = `${CLIENT_TOKEN_PREFIX}${randomBytes(24).toString('base64url')}`;
  const saved = await repo.create({
    name,
    tokenHash: hashClientToken(token),
    prefixHint: token.slice(0, CLIENT_TOKEN_PREFIX.length + 4),
    tournamentIds: input.tournamentIds,
    allowedOrigins: input.allowedOrigins,
    created_by: parseUserId(actorId) ?? null,
    expiresAt: input.expiresAt,
  });
  await audit({
    actor_id: actorId,
    action: 'identity.client-token.create',
    entityType: 'client_token',
    entityId: String(saved.id),
    after: {
      name,
      prefix_hint: saved.prefixHint,
      tournament_ids: input.tournamentIds,
      allowed_origins: input.allowedOrigins,
      expires_at: input.expiresAt?.toISOString() ?? null,
    },
  });
  return { row: saved, token };
}

export async function revokeClientToken(
  repo: ClientTokenRepository,
  audit: AuditWriter,
  actorId: string,
  id: string,
) {
  const tokenId = parseEntityId(id);
  if (tokenId == null) throw DomainError.notFound('Client token not found');
  const row = await repo.revoke(tokenId);
  if (!row) throw DomainError.notFound('Client token not found');
  await audit({
    actor_id: actorId,
    action: 'identity.client-token.revoke',
    entityType: 'client_token',
    entityId: String(tokenId),
    after: { name: row.name, prefix_hint: row.prefixHint },
  });
  return row;
}
