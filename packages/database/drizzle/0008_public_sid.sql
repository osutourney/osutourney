-- Public numeric ids for site URLs. Internal PKs stay UUID (same as legacy Go/Ent).
ALTER TABLE "tournaments" ADD COLUMN IF NOT EXISTS "sid" bigint;
ALTER TABLE "editions" ADD COLUMN IF NOT EXISTS "sid" bigint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'tournaments_sid_seq') THEN
    CREATE SEQUENCE tournaments_sid_seq AS bigint;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'editions_sid_seq') THEN
    CREATE SEQUENCE editions_sid_seq AS bigint;
  END IF;
END $$;

UPDATE "tournaments" t
SET "sid" = s.n
FROM (
  SELECT id, row_number() OVER (ORDER BY created_at ASC, id ASC) AS n
  FROM "tournaments"
) s
WHERE t.id = s.id AND t.sid IS NULL;

UPDATE "editions" e
SET "sid" = s.n
FROM (
  SELECT id, row_number() OVER (ORDER BY created_at ASC, id ASC) AS n
  FROM "editions"
) s
WHERE e.id = s.id AND e.sid IS NULL;

SELECT setval(
  'tournaments_sid_seq',
  GREATEST(1, COALESCE((SELECT MAX(sid) FROM tournaments), 1))
);
SELECT setval(
  'editions_sid_seq',
  GREATEST(1, COALESCE((SELECT MAX(sid) FROM editions), 1))
);

ALTER TABLE "tournaments" ALTER COLUMN "sid" SET DEFAULT nextval('tournaments_sid_seq');
ALTER TABLE "editions" ALTER COLUMN "sid" SET DEFAULT nextval('editions_sid_seq');
ALTER SEQUENCE tournaments_sid_seq OWNED BY tournaments.sid;
ALTER SEQUENCE editions_sid_seq OWNED BY editions.sid;

ALTER TABLE "tournaments" ALTER COLUMN "sid" SET NOT NULL;
ALTER TABLE "editions" ALTER COLUMN "sid" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "tournaments_sid_idx" ON "tournaments" ("sid");
CREATE UNIQUE INDEX IF NOT EXISTS "editions_sid_idx" ON "editions" ("sid");
