UPDATE "match_scores" SET "beatmap_id" = "found"."beatmap_id" FROM (
  SELECT DISTINCT ON ("ms"."id") "ms"."id" AS "score_id", "b"."id" AS "beatmap_id"
  FROM "match_scores" "ms"
  JOIN "matches" "m" ON "m"."id" = "ms"."match_id"
  JOIN "mappools" "p" ON "p"."edition_id" = "m"."edition_id"
  JOIN "beatmaps" "b" ON "b"."mappool_id" = "p"."id" AND "b"."osu_beatmap_id"::text = "ms"."details"->>'osuBeatmapId'
  LEFT JOIN "rounds" "r" ON "r"."id" = "m"."round_id"
  WHERE "ms"."beatmap_id" IS NULL
    AND ("r"."settings"->>'mappool_id' IS NULL OR "r"."settings"->>'mappool_id' = "p"."id"::text OR "p"."round_id" = "m"."round_id")
  ORDER BY "ms"."id", coalesce("r"."settings"->>'mappool_id' = "p"."id"::text, false) DESC, coalesce("p"."round_id" = "m"."round_id", false) DESC, "b"."id"
) "found" WHERE "match_scores"."id" = "found"."score_id";
