-- A tournament now has an owner and works in a Discord server, instead of belonging to one.
ALTER TABLE "tournaments" RENAME COLUMN "guild_id" TO "main_guild_id";--> statement-breakpoint
ALTER TABLE "tournaments" ALTER COLUMN "main_guild_id" DROP NOT NULL;--> statement-breakpoint
ALTER INDEX "tournaments_guild_short_name_idx" RENAME TO "tournaments_main_guild_short_name_idx";--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "owner_user_id" bigint;--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Existing tournaments go to whoever has hosted them the longest, a host before a co-host.
-- The ones with neither stay without an owner: the admins of their server still run them.
UPDATE "tournaments" t SET "owner_user_id" = (
  SELECT s."user_id"
  FROM "staff_members" s
  JOIN "editions" e ON e."id" = s."edition_id"
  WHERE e."tournament_id" = t."id" AND s."active" AND (s."roles" ? 'host' OR s."roles" ? 'co_host')
  ORDER BY (s."roles" ? 'host') DESC, s."created_at", s."id"
  LIMIT 1
);
