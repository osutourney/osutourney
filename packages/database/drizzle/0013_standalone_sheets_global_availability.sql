-- Standalone practice sheets (nullable team.edition_id) + global availability.

ALTER TABLE "teams" ALTER COLUMN "edition_id" DROP NOT NULL;--> statement-breakpoint

ALTER TABLE "user_availabilities" ALTER COLUMN "edition_id" DROP NOT NULL;--> statement-breakpoint

-- One global availability row per user (edition_id IS NULL). Partial unique
-- index so edition-scoped historical rows (if any) do not collide.
DROP INDEX IF EXISTS "user_availabilities_user_global_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "user_availabilities_user_global_idx"
  ON "user_availabilities" ("user_id")
  WHERE "edition_id" IS NULL;--> statement-breakpoint
