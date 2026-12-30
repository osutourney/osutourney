import type { Database } from '@osutourney/database';
import { platformMembers } from '@osutourney/database/operations';
import { and, eq } from 'drizzle-orm';

export async function isActivePlatformMember(db: Database, userId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: platformMembers.id })
    .from(platformMembers)
    .where(and(eq(platformMembers.user_id, userId), eq(platformMembers.active, true)))
    .limit(1);
  return Boolean(row);
}
