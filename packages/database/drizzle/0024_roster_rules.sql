ALTER TABLE "editions" ADD COLUMN IF NOT EXISTS "team_roster_min" integer;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "bws" integer;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "rating" double precision;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "tier" varchar(12);
