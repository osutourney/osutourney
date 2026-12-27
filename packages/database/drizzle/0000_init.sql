CREATE TABLE IF NOT EXISTS "processed_events" (
  "event_id" varchar(128) PRIMARY KEY NOT NULL,
  "job_name" text NOT NULL,
  "processed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "region" varchar(64)
);

CREATE TABLE IF NOT EXISTS "versioned_entities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "version" bigint DEFAULT 1 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "versioned_entities_name_idx" ON "versioned_entities" ("name");
