import type { Database } from '@osutourney/database';
import { platformMembers, supportTickets } from '@osutourney/database/operations';
import { eq } from 'drizzle-orm';

export async function hasOperationsActivity(db: Database, userId: number): Promise<boolean> {
  const found = await Promise.all([
    db.select({ id: platformMembers.id }).from(platformMembers).where(eq(platformMembers.user_id, userId)).limit(1),
    db.select({ id: supportTickets.id }).from(supportTickets).where(eq(supportTickets.user_id, userId)).limit(1),
  ]);
  return found.some((rows) => rows.length > 0);
}
