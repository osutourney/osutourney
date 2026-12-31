-- Several divisions used to be on by default, so nobody chose it. From now on it is off unless the
-- host turns it on: each edition gets its own flag, on only where it already has several divisions.
-- Editions switched off by their host or tournament stay as they are.
UPDATE "editions" AS e SET "settings" = e."settings" || jsonb_build_object('modules',
    CASE WHEN jsonb_typeof(e."settings" -> 'modules') = 'object' THEN e."settings" -> 'modules' ELSE '{}'::jsonb END
    || jsonb_build_object('multiDivision', (SELECT count(*) > 1 FROM "divisions" d WHERE d."edition_id" = e."id")))
  FROM "tournaments" AS t
  WHERE t."id" = e."tournament_id"
    AND COALESCE(e."settings" #>> '{modules,multiDivision}', t."settings" #>> '{modules,multiDivision}', 'true') <> 'false';--> statement-breakpoint
UPDATE "editions" SET "settings" = jsonb_set("settings", '{modulesSnapshot,multiDivision}', "settings" #> '{modules,multiDivision}')
  WHERE jsonb_typeof("settings" -> 'modulesSnapshot') = 'object' AND "settings" #> '{modules,multiDivision}' IS NOT NULL;
