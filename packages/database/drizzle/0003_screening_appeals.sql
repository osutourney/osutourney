ALTER TABLE "screenings" ADD COLUMN IF NOT EXISTS "appealable" boolean DEFAULT false NOT NULL;
ALTER TABLE "screenings" ADD COLUMN IF NOT EXISTS "appeal_messages" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "screenings" ADD COLUMN IF NOT EXISTS "appeal_status" varchar(24);
