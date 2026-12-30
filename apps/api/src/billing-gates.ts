import { readTournament } from '@osutourney/tournament';
import { ForbiddenException } from '@nestjs/common';
import { BillingService } from '@osutourney/billing';
import type { Database } from '@osutourney/database';
import { readEditionGuildId } from '@osutourney/edition';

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
  const guildId = await readEditionGuildId(db, editionId, readTournament);
  if (!guildId) throw new ForbiddenException('Edition guild not found');
  return assertGuildDonorAccess(billing, guildId);
}

export async function banchoLimitForEdition(
  billing: BillingService,
  db: Database,
  editionId: number,
): Promise<number> {
  const guildId = await readEditionGuildId(db, editionId, readTournament);
  if (!guildId) return 1;
  return billing.banchoConcurrentLimit(guildId);
}
