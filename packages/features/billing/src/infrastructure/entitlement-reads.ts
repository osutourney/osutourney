import type { Database } from '@osutourney/database';
import { entitlements } from '@osutourney/database/billing';
import { eq } from 'drizzle-orm';

export async function readGuildEntitlement(db: Database, guildId: string) {
  const [row] = await db.select().from(entitlements).where(eq(entitlements.guild_id, guildId)).limit(1);
  return row;
}
