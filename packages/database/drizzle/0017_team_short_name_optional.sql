-- Teams no longer have a short name: drop the per-edition unique index and make the legacy column optional.

DROP INDEX IF EXISTS "teams_edition_short_name_idx";--> statement-breakpoint

ALTER TABLE "teams" ALTER COLUMN "short_name" DROP NOT NULL;
