import type { Database } from '@osutourney/database';
import { tournaments } from '@osutourney/database/tournament';
import { eq } from 'drizzle-orm';

/** Settings of a server's tournament. */
export async function readGuildTournamentSettings(db: Database, guildId: string) {
  const [row] = await db.select({ settings: tournaments.settings }).from(tournaments)
    .where(eq(tournaments.main_guild_id, guildId)).limit(1);
  return row?.settings;
}
