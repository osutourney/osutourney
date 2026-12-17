-- Each beatmap records the mappooler (staff) who picked it; the pool shows the distinct list.

ALTER TABLE "beatmaps" ADD COLUMN "pooler_id" bigint REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint

CREATE INDEX "beatmaps_pooler_id_idx" ON "beatmaps" ("pooler_id");
