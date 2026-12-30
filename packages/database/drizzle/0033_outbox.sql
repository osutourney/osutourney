CREATE INDEX IF NOT EXISTS "domain_events_unpublished_idx" ON "domain_events" USING btree ("type","id") WHERE "published_at" IS NULL;
