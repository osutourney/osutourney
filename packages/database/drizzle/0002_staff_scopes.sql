ALTER TABLE "staff_members" ADD COLUMN IF NOT EXISTS "scope_type" varchar(24);
ALTER TABLE "staff_members" ADD COLUMN IF NOT EXISTS "region_codes" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "staff_members" ADD COLUMN IF NOT EXISTS "division_id" uuid;
ALTER TABLE "staff_members" ADD COLUMN IF NOT EXISTS "host_guild_id" varchar(32);
DO $$ BEGIN
 ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_division_id_divisions_id_fk"
 FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE set null;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
