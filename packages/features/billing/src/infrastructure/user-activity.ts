import type { Database } from '@osutourney/database';
import { billingActions, entitlements } from '@osutourney/database/billing';
import { eq } from 'drizzle-orm';

export async function hasBillingActivity(db: Database, userId: number): Promise<boolean> {
  const found = await Promise.all([
    db.select({ id: entitlements.id }).from(entitlements).where(eq(entitlements.user_id, userId)).limit(1),
    db.select({ id: billingActions.id }).from(billingActions).where(eq(billingActions.user_id, userId)).limit(1),
  ]);
  return found.some((rows) => rows.length > 0);
}
