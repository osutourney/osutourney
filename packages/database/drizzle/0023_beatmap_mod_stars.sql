-- Slots with fixed mods (HD, HR, DT…) were rated without them. Clearing the wrong value makes the
-- worker (`mappool.refresh-star-ratings`) ask osu! again; until then the base rating is shown.
UPDATE "beatmaps" SET "star_rating_mods" = NULL
WHERE "star_rating_mods" = "star_rating"
	AND "slot" ~* '^(HD|HR|DT|HT|EZ|FL|NC){1,2}[0-9]*$';
--> statement-breakpoint
-- Outside osu! the converted maps had the rating of osu!: ask again for every map of those editions.
UPDATE "beatmaps" SET "star_rating_mods" = NULL
WHERE "mappool_id" IN (
	SELECT "mappools"."id" FROM "mappools"
	JOIN "editions" ON "editions"."id" = "mappools"."edition_id"
	WHERE "editions"."gamemode" <> 'osu'
);
