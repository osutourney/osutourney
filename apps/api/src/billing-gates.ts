import { ForbiddenException } from '@nestjs/common';
import { BillingService } from '@osutourney/billing';
import { editions, tournaments, type Database } from '@osutourney/database';
import { eq } from 'drizzle-orm';

export async function guildIdForEdition(
  db: Database,
  editionId: number,
): Promise<string | null> {
  const [row] = await db
    .select({ guild_id: tournaments.guild_id })
    .from(editions)
    .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
    .where(eq(editions.id, editionId))
    .limit(1);
  return row?.guild_id ? String(row.guild_id) : null;
}

async function assertGuildDonorAccess(
  billing: BillingService,
  guildId: string,
): Promise<string> {
  try {
    await billing.assertGuildDonor(guildId);
  } catch (error) {
    if (error instanceof Error && error.message === 'donation_required') {
      throw new ForbiddenException({
        message: 'donation_required',
        error: 'DONATION_REQUIRED',
        guild_id: guildId,
      });
    }
    throw error;
  }
  return guildId;
}

export async function assertEditionDonorAccess(
  billing: BillingService,
  db: Database,
  editionId: number,
): Promise<string> {
  const guildId = await guildIdForEdition(db, editionId);
  if (!guildId) throw new ForbiddenException('Edition guild not found');
  return assertGuildDonorAccess(billing, guildId);
}

export async function assertTournamentDonorAccess(
  billing: BillingService,
  db: Database,
  tournamentId: number,
): Promise<string> {
  const [row] = await db
    .select({ guild_id: tournaments.guild_id })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);
  const guildId = row?.guild_id ? String(row.guild_id) : null;
  if (!guildId) throw new ForbiddenException('Tournament guild not found');
  return assertGuildDonorAccess(billing, guildId);
}

export async function banchoLimitForEdition(
  billing: BillingService,
  db: Database,
  editionId: number,
): Promise<number> {
  const guildId = await guildIdForEdition(db, editionId);
  if (!guildId) return 1;
  return billing.banchoConcurrentLimit(guildId);
}
