import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { tournaments, type Database } from '@osutourney/database';
import { and, eq, inArray } from 'drizzle-orm';
import type { AuthRequest } from './auth-request.js';

/** API keys can never mint, rotate or revoke API keys. */
export function assertNotApiKeyAuth(request: AuthRequest): void {
  if (request.auth?.kind !== 'apiKey') return;
  throw new ForbiddenException('API key cannot manage API keys');
}

/** `'all'` → null (guild-wide); otherwise the ids, validated to belong to the guild. */
export async function resolveApiKeyTournamentIds(
  db: Database,
  guildId: string,
  requested: 'all' | readonly (string | number)[],
): Promise<number[] | null> {
  if (requested === 'all') return null;
  const ids = [...new Set(requested.map(Number))].filter((id) => Number.isInteger(id) && id > 0);
  if (ids.length === 0) throw new BadRequestException('tournament_ids must be non-empty');
  const rows = await db.select({ id: tournaments.id })
    .from(tournaments)
    .where(and(eq(tournaments.guild_id, guildId), inArray(tournaments.id, ids)));
  if (rows.length !== ids.length) {
    throw new BadRequestException('tournament_ids must belong to the selected guild');
  }
  return ids;
}
