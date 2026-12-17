ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "country" varchar(8);
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "timezone" varchar(64);
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "is_reserve" boolean NOT NULL DEFAULT false;
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "source" varchar(32) NOT NULL DEFAULT 'manual';
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "average_rank" integer;
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "countries" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "editor_player_ids" jsonb NOT NULL DEFAULT '[]'::jsonb;
