ALTER TABLE "entitlements" ADD COLUMN IF NOT EXISTS "guild_id" varchar(32);
ALTER TABLE "entitlements" ADD COLUMN IF NOT EXISTS "plan" varchar(64) DEFAULT 'free' NOT NULL;
ALTER TABLE "entitlements" ADD COLUMN IF NOT EXISTS "status" varchar(24) DEFAULT 'active' NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "entitlements_guild_idx" ON "entitlements" USING btree ("guild_id");

ALTER TABLE "notifications" ALTER COLUMN "user_id" DROP NOT NULL;
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "edition_id" uuid;
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "delivery_note" text;
DO $$ BEGIN
 ALTER TABLE "notifications" ADD CONSTRAINT "notifications_edition_id_editions_id_fk"
 FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE cascade;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "contributors" ADD COLUMN IF NOT EXISTS "edition_id" uuid;
DO $$ BEGIN
 ALTER TABLE "contributors" ADD CONSTRAINT "contributors_edition_id_editions_id_fk"
 FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE cascade;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
