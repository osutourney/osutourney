import { guildOfEdition } from '@osutourney/wiring';
import type { BillingDirectory } from '@osutourney/billing';
import type { Database } from '@osutourney/database';
import { readUser } from '@osutourney/identity';
import { isActivePlatformMember } from '@osutourney/operations';
import { listStaffGuildRows } from '@osutourney/roster';

/** Billing's questions about people, answered by the modules that own them. */
export function billingDirectory(db: Database): BillingDirectory {
  return {
    isPlatformMember: (userId) => isActivePlatformMember(db, userId),
    isGuildStaff: async (userId, guildId) => (await listStaffGuildRows(db, userId, guildOfEdition))
      .some((row) => row.active && row.guild_id === guildId),
    discordIdOf: async (userId) => (await readUser(db, userId))?.discordId ?? null,
  };
}
