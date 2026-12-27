-- V1 division flow: edition-owned divisions, registration-first pool,
-- post-screening assignment, manual lifecycle and confirmed winners.

-- Tournaments that already had divisions but no edition get a bootstrap edition.
INSERT INTO "editions" ("tournament_id", "index", "name", "status")
SELECT t."id", 0, 'Main', 'draft'
FROM "tournaments" t
WHERE EXISTS (SELECT 1 FROM "divisions" d WHERE d."tournament_id" = t."id")
  AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."tournament_id" = t."id");--> statement-breakpoint

ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "edition_id" bigint;--> statement-breakpoint
UPDATE "divisions" d
SET "edition_id" = (
  SELECT e."id" FROM "editions" e
  WHERE e."tournament_id" = d."tournament_id"
  ORDER BY e."id" ASC LIMIT 1
)
WHERE d."edition_id" IS NULL;--> statement-breakpoint
DELETE FROM "divisions" WHERE "edition_id" IS NULL;--> statement-breakpoint
ALTER TABLE "divisions" ALTER COLUMN "edition_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "divisions" ADD CONSTRAINT"divisions_edition_id_editions_id_fk"
  FOREIGN KEY ("edition_id") REFERENCES "editions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "divisions_edition_slug_idx" ON "divisions" USING btree ("edition_id","slug");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "divisions_edition_id_idx" ON "divisions" USING btree ("edition_id");--> statement-breakpoint

ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "eligibility_rules" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "capacity" integer;--> statement-breakpoint
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "status" varchar(24) DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "started_at" timestamptz;--> statement-breakpoint
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "completed_at" timestamptz;--> statement-breakpoint
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "winner_team_id" bigint;--> statement-breakpoint
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "winner_source" varchar(24);--> statement-breakpoint
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "winner_confirmed_at" timestamptz;--> statement-breakpoint
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "winner_confirmed_by" bigint;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "divisions_edition_status_idx" ON "divisions" USING btree ("edition_id","status");--> statement-breakpoint

ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "division_id" bigint;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "division_assigned_by" bigint;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "division_assigned_at" timestamptz;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "division_assignment_reason" text;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "division_assignment_source" varchar(24);--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT"teams_division_id_divisions_id_fk"
  FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teams_division_id_idx" ON "teams" USING btree ("division_id");--> statement-breakpoint

ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "division_id" bigint;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "division_assigned_by" bigint;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "division_assigned_at" timestamptz;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "division_assignment_reason" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "division_assignment_source" varchar(24);--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT"players_division_id_divisions_id_fk"
  FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "players_division_id_idx" ON "players" USING btree ("division_id");--> statement-breakpoint

ALTER TABLE "rounds" ALTER COLUMN "phase_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN IF NOT EXISTS "division_id" bigint;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT"rounds_division_id_divisions_id_fk"
  FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "rounds_division_id_idx" ON "rounds" USING btree ("division_id");--> statement-breakpoint

ALTER TABLE "brackets" ALTER COLUMN "phase_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "brackets" ADD COLUMN IF NOT EXISTS "division_id" bigint;--> statement-breakpoint
ALTER TABLE "brackets" ADD CONSTRAINT"brackets_division_id_divisions_id_fk"
  FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "brackets_division_id_idx" ON "brackets" USING btree ("division_id");--> statement-breakpoint
UPDATE "brackets" b
SET "division_id" = (
  SELECT d."id" FROM "divisions" d
  JOIN "phases" p ON p."edition_id" = d."edition_id"
  WHERE p."id" = b."phase_id" ORDER BY d."id" ASC LIMIT 1
)
WHERE b."division_id" IS NULL AND b."phase_id" IS NOT NULL;--> statement-breakpoint
UPDATE "rounds" r
SET "division_id" = (
  SELECT b."division_id" FROM "brackets" b WHERE b."phase_id" = r."phase_id" AND b."division_id" IS NOT NULL LIMIT 1
)
WHERE r."division_id" IS NULL AND r."phase_id" IS NOT NULL;--> statement-breakpoint

ALTER TABLE "lobbies" ADD COLUMN IF NOT EXISTS "division_id" bigint;--> statement-breakpoint
ALTER TABLE "lobbies" ADD CONSTRAINT"lobbies_division_id_divisions_id_fk"
  FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lobbies_division_id_idx" ON "lobbies" USING btree ("division_id");--> statement-breakpoint
UPDATE "lobbies" l SET "division_id" = r."division_id"
FROM "rounds" r WHERE r."id" = l."round_id" AND l."division_id" IS NULL;--> statement-breakpoint

ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "division_id" bigint;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT"matches_division_id_divisions_id_fk"
  FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "matches_division_id_idx" ON "matches" USING btree ("division_id");--> statement-breakpoint
UPDATE "matches" m SET "division_id" = r."division_id"
FROM "rounds" r WHERE r."id" = m."round_id" AND m."division_id" IS NULL;--> statement-breakpoint

ALTER TABLE "divisions" DROP CONSTRAINT IF EXISTS "divisions_tournament_id_tournaments_id_fk";--> statement-breakpoint
DROP INDEX IF EXISTS "divisions_tournament_slug_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "divisions_tournament_id_idx";--> statement-breakpoint
ALTER TABLE "divisions" DROP COLUMN IF EXISTS "tournament_id";--> statement-breakpoint
