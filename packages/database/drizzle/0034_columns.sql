-- Columns for what SQL filters by or several processes write. The old JSON keys stay, so the
-- previous release can still run against this schema.
ALTER TABLE "lobbies" ADD COLUMN "bracket_node_id" bigint GENERATED ALWAYS AS (
  CASE WHEN settings->>'bracket_node_id' ~ '^[0-9]{1,18}$' THEN (settings->>'bracket_node_id')::bigint END
) STORED;--> statement-breakpoint
CREATE INDEX "lobbies_bracket_node_id_idx" ON "lobbies" USING btree ("bracket_node_id");--> statement-breakpoint
ALTER TABLE "mappools" ADD COLUMN "mappack_status" varchar(16);--> statement-breakpoint
ALTER TABLE "mappools" ADD COLUMN "mappack_error" text;--> statement-breakpoint
ALTER TABLE "mappools" ADD COLUMN "mappack_maps" text;--> statement-breakpoint
UPDATE "mappools" SET
  "mappack_status" = CASE WHEN rules->>'mappackStatus' IN ('building', 'ready', 'failed', 'paused') THEN rules->>'mappackStatus' END,
  "mappack_error" = rules->>'mappackError',
  "mappack_maps" = rules->>'mappackMaps'
WHERE rules ?| array['mappackStatus', 'mappackError', 'mappackMaps'];--> statement-breakpoint
-- A Discord webhook does not fit in 32 characters.
ALTER TABLE "notifications" ALTER COLUMN "channel" SET DATA TYPE text;
