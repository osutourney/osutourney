-- min_rank is the best (lowest) rank allowed and max_rank the worst. Screening used to read them the
-- other way round, so limits saved with the minimum above the maximum were typed to satisfy it:
-- swap those. Limits with a single bound cannot be told apart and stay as they are.
CREATE FUNCTION pg_temp.swap_rank_limits(rules jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN jsonb_typeof(rules -> 'minRank') = 'number' AND jsonb_typeof(rules -> 'maxRank') = 'number'
      AND (rules ->> 'minRank')::numeric > (rules ->> 'maxRank')::numeric
    THEN rules || jsonb_build_object('minRank', rules -> 'maxRank', 'maxRank', rules -> 'minRank')
    ELSE rules
  END
$$;--> statement-breakpoint
UPDATE "editions" SET "min_rank" = "max_rank", "max_rank" = "min_rank" WHERE "min_rank" > "max_rank";--> statement-breakpoint
UPDATE "editions" SET "settings" = jsonb_set("settings", '{eligibility}', pg_temp.swap_rank_limits("settings" -> 'eligibility'))
  WHERE jsonb_typeof("settings" -> 'eligibility') = 'object';--> statement-breakpoint
UPDATE "editions" SET "settings" = jsonb_set("settings", '{eligibility,rules}', pg_temp.swap_rank_limits("settings" #> '{eligibility,rules}'))
  WHERE jsonb_typeof("settings" #> '{eligibility,rules}') = 'object';--> statement-breakpoint
UPDATE "divisions" SET "eligibility_rules" = pg_temp.swap_rank_limits("eligibility_rules")
  WHERE jsonb_typeof("eligibility_rules") = 'object';--> statement-breakpoint
UPDATE "divisions" SET "settings" = jsonb_set("settings", '{rules}', pg_temp.swap_rank_limits("settings" -> 'rules'))
  WHERE jsonb_typeof("settings" -> 'rules') = 'object';--> statement-breakpoint
UPDATE "eligibility_policies" SET "rules" = pg_temp.swap_rank_limits("rules") WHERE jsonb_typeof("rules") = 'object';
