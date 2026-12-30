-- The teams and the staff of a lobby, as rows SQL can query and join. `lobbies.settings` stays the
-- place they are written (the API and the installed desktop app read them there); the database
-- keeps these tables in step, so no writer can forget to. Ids of rows that no longer exist are
-- left out.
CREATE TABLE "lobby_teams" (
  "lobby_id" bigint NOT NULL REFERENCES "lobbies"("id") ON DELETE cascade,
  "team_id" bigint NOT NULL REFERENCES "teams"("id") ON DELETE cascade,
  CONSTRAINT "lobby_teams_pkey" PRIMARY KEY ("lobby_id", "team_id")
);--> statement-breakpoint
CREATE INDEX "lobby_teams_team_id_idx" ON "lobby_teams" USING btree ("team_id");--> statement-breakpoint
CREATE TABLE "lobby_staff" (
  "lobby_id" bigint NOT NULL REFERENCES "lobbies"("id") ON DELETE cascade,
  "user_id" bigint NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "role" varchar(16) NOT NULL,
  CONSTRAINT "lobby_staff_pkey" PRIMARY KEY ("lobby_id", "role", "user_id")
);--> statement-breakpoint
CREATE INDEX "lobby_staff_user_id_idx" ON "lobby_staff" USING btree ("user_id");--> statement-breakpoint
-- The ids of a JSON list, or of the single value when there is no list.
CREATE FUNCTION "lobby_setting_ids"(list jsonb, single jsonb) RETURNS SETOF bigint LANGUAGE sql IMMUTABLE AS $$
  SELECT DISTINCT value::bigint
  FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(list) = 'array' THEN list ELSE jsonb_build_array(single) END
  ) AS ids(value)
  WHERE value ~ '^[0-9]{1,18}$'
$$;--> statement-breakpoint
CREATE FUNCTION "sync_lobby_members"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM lobby_teams WHERE lobby_id = NEW.id;
  INSERT INTO lobby_teams (lobby_id, team_id)
    SELECT NEW.id, teams.id FROM lobby_setting_ids(NEW.settings->'team_ids', NULL) AS ids(id)
    JOIN teams ON teams.id = ids.id;
  DELETE FROM lobby_staff WHERE lobby_id = NEW.id;
  INSERT INTO lobby_staff (lobby_id, user_id, role)
    SELECT NEW.id, users.id, roles.role
    FROM unnest(ARRAY['referee', 'streamer', 'caster']) AS roles(role)
    CROSS JOIN LATERAL lobby_setting_ids(NEW.settings->(roles.role || '_ids'), NEW.settings->(roles.role || '_id')) AS ids(id)
    JOIN users ON users.id = ids.id;
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE TRIGGER "lobbies_sync_members" AFTER INSERT OR UPDATE OF "settings" ON "lobbies"
  FOR EACH ROW EXECUTE FUNCTION "sync_lobby_members"();--> statement-breakpoint
-- Fills the tables for the lobbies that already exist.
UPDATE "lobbies" SET "settings" = "settings";
