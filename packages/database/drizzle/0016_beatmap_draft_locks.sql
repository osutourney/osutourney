-- Drafts: a pool can forbid banning or protecting specific maps (the tiebreaker is always both).

ALTER TABLE "beatmaps" ADD COLUMN "unbannable" boolean DEFAULT false NOT NULL;--> statement-breakpoint

ALTER TABLE "beatmaps" ADD COLUMN "unprotectable" boolean DEFAULT false NOT NULL;