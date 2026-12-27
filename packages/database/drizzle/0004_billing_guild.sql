ALTER TABLE "entitlements" ADD COLUMN IF NOT EXISTS "payment_status" varchar(32);
ALTER TABLE "entitlements" ADD COLUMN IF NOT EXISTS "billing_interval" varchar(16);
ALTER TABLE "entitlements" ADD COLUMN IF NOT EXISTS "grace_until" timestamptz;
ALTER TABLE "entitlements" ADD COLUMN IF NOT EXISTS "cancels_on" timestamptz;
