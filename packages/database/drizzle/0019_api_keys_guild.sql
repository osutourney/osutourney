ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "guild_id" varchar(32);
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "access_mode" varchar(16) DEFAULT 'read' NOT NULL;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "tournament_ids" jsonb;
--> statement-breakpoint
UPDATE "api_keys" SET "revoked" = true WHERE "guild_id" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_keys_guild_id_idx" ON "api_keys" ("guild_id");
