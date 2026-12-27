CREATE INDEX IF NOT EXISTS "lobbies_status_scheduled_at_idx" ON "lobbies" USING "btree" ("status", "scheduled_at");
