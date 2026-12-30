import type { Database } from '@osutourney/database';
import { billingActions, editionLicenses, licenseCredits } from '@osutourney/database/billing';
import { eq } from 'drizzle-orm';

export async function hasBillingActivity(db: Database, userId: number): Promise<boolean> {
  const found = await Promise.all([
    db.select({ id: billingActions.id }).from(billingActions).where(eq(billingActions.user_id, userId)).limit(1),
    db.select({ id: licenseCredits.id }).from(licenseCredits).where(eq(licenseCredits.user_id, userId)).limit(1),
    db.select({ id: editionLicenses.id }).from(editionLicenses).where(eq(editionLicenses.user_id, userId)).limit(1),
  ]);
  return found.some((rows) => rows.length > 0);
}
