#!/usr/bin/env python3
"""ETL legacy Nest/Go prod (bigint) -> monorepo USA primary (bigint, post-0010).

Source: container ``ot-prod-pg-ro`` / DB ``osutourney_prod`` (same volume as the
2026-11-17 backup). Target: Swarm ``osutourney_postgres`` / DB ``osutourney``.

Unlike the old UUID ETL, this one preserves the legacy numeric ids. Run with
POSTGRES_USER / POSTGRES_PASSWORD in the environment (from deploy/env/usa.env).

Usage:
  python3 etl_nest_prod_to_monorepo_bigint.py [--dry-run]
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from html.parser import HTMLParser
from typing import Any

CDN_BASE = os.environ.get("CDN_PUBLIC_BASE", "https://cdn.osutourney.com").rstrip("/")
LEGACY_CDN = "https://cdn.osutourney.com"
SRC_CONTAINER = os.environ.get("SRC_PG", "ot-prod-pg-ro")
SRC_DB = os.environ.get("SRC_DB", "osutourney_prod")
DST_DB = "osutourney"
PGUSER = os.environ.get("POSTGRES_USER", "")
PGPASSWORD = os.environ.get("POSTGRES_PASSWORD", "")
DRY_RUN = "--dry-run" in sys.argv

REPORT_PATH = "/home/deploy/etl/bigint-etl-report.txt"
MAP_PATH = "/home/deploy/etl/bigint-id-map.json"
SQL_PATH = "/tmp/etl_bigint.sql"

TABLES = (
    "users", "tournaments", "editions", "phases", "staff_members", "rounds",
    "brackets", "mappools", "beatmaps", "platform_members", "user_availabilities",
    "teams", "team_workspaces", "entitlements",
)


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []

    def handle_data(self, data: str) -> None:
        if data.strip():
            self.parts.append(data)


def strip_html(html: str) -> str:
    parser = _TextExtractor()
    try:
        parser.feed(html or "")
    except Exception:
        return re.sub(r"<[^>]+>", "", html or "")
    return " ".join(parser.parts).strip()


def rewrite_url(value: Any) -> Any:
    if not isinstance(value, str) or not value:
        return value
    url = value.strip()
    if url.startswith(f"{CDN_BASE}/uploads/"):
        return url.replace(f"{CDN_BASE}/uploads/", f"{CDN_BASE}/", 1)
    if url.startswith("/uploads/"):
        return f"{CDN_BASE}/{url[len('/uploads/'):]}"
    if url.startswith("/editions/") or url.startswith("/tournaments/"):
        return f"{CDN_BASE}{url}"
    if "api.osutourney.com/uploads/" in url:
        return url.replace("https://api.osutourney.com/uploads/", f"{CDN_BASE}/").replace(
            "http://api.osutourney.com/uploads/", f"{CDN_BASE}/"
        )
    if url.startswith(f"{LEGACY_CDN}/uploads/"):
        return url.replace(f"{LEGACY_CDN}/uploads/", f"{CDN_BASE}/", 1)
    return url


def rewrite_json(value: Any) -> Any:
    if isinstance(value, str):
        return rewrite_url(value)
    if isinstance(value, list):
        return [rewrite_json(v) for v in value]
    if isinstance(value, dict):
        return {k: rewrite_json(v) for k, v in value.items()}
    return value


def parse_json(value: Any, default: Any) -> Any:
    if value is None or value == "":
        return default
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (ValueError, TypeError):
            return default
    return value


def as_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def sql_literal(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, (dict, list)):
        value = json.dumps(value, ensure_ascii=False)
    text = str(value)
    return "'" + text.replace("'", "''") + "'"


def json_literal(value: Any) -> str:
    return sql_literal(value) + "::jsonb"


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:64] or ""


def run(cmd: list[str], *, stdin: str | None = None) -> str:
    result = subprocess.run(
        cmd, input=stdin, check=True, capture_output=True, text=True
    )
    return result.stdout


def src(sql: str) -> str:
    return run([
        "docker", "exec", SRC_CONTAINER, "psql", "-U", "osutourney",
        "-d", SRC_DB, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql,
    ])


def src_rows(sql: str) -> list[dict[str, Any]]:
    raw = src(f"SELECT COALESCE(json_agg(t), '[]'::json) FROM ({sql}) t").strip() or "[]"
    return json.loads(raw)


def find_dst_container() -> str:
    out = run([
        "docker", "ps", "-q", "-f", "name=osutourney_postgres"
    ]).strip()
    if not out:
        raise SystemExit("destination postgres container not found")
    return out.splitlines()[0]


def dst_scalar(container: str, sql: str) -> str:
    return run([
        "docker", "exec", "-e", f"PGPASSWORD={PGPASSWORD}", container,
        "psql", "-U", PGUSER, "-d", DST_DB, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql,
    ]).strip()


def dst_batch(container: str, statements: list[str]) -> str:
    sql = "\n".join(statements) + "\n"
    with open(SQL_PATH, "w", encoding="utf-8") as handle:
        handle.write(sql)
    if DRY_RUN:
        return f"DRY_RUN: wrote {len(statements)} statements to {SQL_PATH}"
    result = subprocess.run(
        [
            "docker", "exec", "-i", "-e", f"PGPASSWORD={PGPASSWORD}", container,
            "psql", "-U", PGUSER, "-d", DST_DB, "-v", "ON_ERROR_STOP=1",
            "--single-transaction", "-q", "-f", "-",
        ],
        input=sql, capture_output=True, text=True,
    )
    if result.returncode != 0:
        sys.stderr.write(result.stderr)
        raise SystemExit(f"destination batch failed ({result.returncode}); transaction rolled back")
    return f"applied {len(statements)} statements"


def portal_from_edition(row: dict[str, Any]) -> dict[str, Any]:
    theme = parse_json(row.get("portal_theme"), {})
    pages_in = parse_json(row.get("content_pages"), [])
    pages: list[dict[str, Any]] = []
    if isinstance(pages_in, list):
        for i, page in enumerate(pages_in):
            if not isinstance(page, dict):
                continue
            body = strip_html(str(page.get("bodyHtml") or page.get("body") or ""))
            blocks: list[dict[str, Any]] = []
            if body:
                blocks.append({
                    "id": f"text-{i}",
                    "type": "text",
                    "style": {},
                    "props": {"text": body[:20_000]},
                })
            pages.append({
                "id": str(page.get("id") or f"page-{i}"),
                "slug": str(page.get("slug") or f"page-{i}").lower(),
                "title": str(page.get("title") or "Page")[:128],
                "published": bool(page.get("published")),
                "order": as_int(page.get("order"), i),
                "blocks": blocks,
            })
    if not pages:
        pages = [
            {"id": "home", "slug": "home", "title": "Home", "published": False, "order": 0, "blocks": []},
            {"id": "rules", "slug": "rules", "title": "Rules", "published": False, "order": 1, "blocks": []},
            {"id": "about", "slug": "about", "title": "About", "published": False, "order": 2, "blocks": []},
        ]
    portal: dict[str, Any] = {
        "theme": rewrite_json(theme) if isinstance(theme, dict) else {},
        "pages": pages,
    }
    for source_key in ("icon", "cover", "banner"):
        value = rewrite_url(row.get(source_key))
        if value:
            portal[source_key] = value
    if not portal.get("banner") and isinstance(theme, dict):
        banner = rewrite_url(theme.get("banner") or theme.get("bannerUrl"))
        if banner:
            portal["banner"] = banner
    return rewrite_json(portal)


def main() -> None:
    if not PGUSER or not PGPASSWORD:
        raise SystemExit("POSTGRES_USER / POSTGRES_PASSWORD must be set")
    container = find_dst_container()
    report: list[str] = []
    statements: list[str] = []
    id_map: dict[str, dict[str, str]] = {name: {} for name in (
        "users", "tournaments", "editions", "phases", "staff_members",
        "rounds", "brackets", "mappools", "beatmaps", "platform_members",
        "user_availabilities", "teams", "team_workspaces",
    )}

    def add(kind: str, old: Any, new: Any) -> None:
        id_map[kind][str(old)] = str(new)

    def log(message: str) -> None:
        print(message, flush=True)
        report.append(message)

    log(f"DST={container} SRC={SRC_CONTAINER}/{SRC_DB} CDN={CDN_BASE} DRY_RUN={DRY_RUN}")

    # Legacy weekly availability has no edition in the old schema, while the
    # new table requires one. It is migrated as rows attached to the first
    # migrated edition and also kept in each user's profile for reference.
    availabilities = src_rows(
        "SELECT id, user_id, edition_id, round_id, slots, timezone, meta, created_at, updated_at "
        "FROM user_availabilities ORDER BY id"
    )
    avail_by_user: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in availabilities:
        item = dict(row)
        item["slots"] = parse_json(row.get("slots"), [])
        item["meta"] = parse_json(row.get("meta"), {})
        avail_by_user[str(row["user_id"])].append(item)

    # 1. users (merge id=1 with the auto-created account from 2026-11-25)
    users = src_rows(
        "SELECT id, created_at, updated_at, discord_id, discord_name, discord_avatar, "
        "osu_id, osu_name, osu_avatar, avatar, cover, bio, timezone, locale, osu_playmode, "
        "preferences FROM users ORDER BY id"
    )
    user_ids = {as_int(row["id"]) for row in users}
    for row in users:
        uid = as_int(row["id"])
        add("users", uid, uid)
        profile = {
            "discord_name": row.get("discord_name"),
            "osu_name": row.get("osu_name"),
            "preferences": parse_json(row.get("preferences"), {}),
            "bio": row.get("bio"),
            "cover": rewrite_url(row.get("cover")),
            "locale": row.get("locale"),
            "osu_playmode": row.get("osu_playmode"),
            "legacy_availability": avail_by_user.get(str(uid), []),
        }
        statements.append(
            "INSERT INTO users (id, discord_id, osu_id, username, avatar_url, timezone, "
            "profile, disabled, created_at, updated_at) VALUES ("
            + ", ".join([
                str(uid),
                sql_literal(row.get("discord_id")),
                sql_literal(str(row["osu_id"]) if row.get("osu_id") else None),
                sql_literal((row.get("osu_name") or row.get("discord_name") or f"user-{uid}")[:64]),
                sql_literal(rewrite_url(row.get("avatar") or row.get("osu_avatar") or row.get("discord_avatar"))),
                sql_literal(row.get("timezone")),
                json_literal(profile),
                "FALSE",
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ])
            + ") ON CONFLICT (id) DO UPDATE SET "
            "discord_id = COALESCE(users.discord_id, EXCLUDED.discord_id), "
            "osu_id = COALESCE(users.osu_id, EXCLUDED.osu_id), "
            "username = COALESCE(users.username, EXCLUDED.username), "
            "avatar_url = COALESCE(users.avatar_url, EXCLUDED.avatar_url), "
            "timezone = COALESCE(users.timezone, EXCLUDED.timezone), "
            "profile = COALESCE(users.profile, '{}'::jsonb) || EXCLUDED.profile, "
            "updated_at = EXCLUDED.updated_at;"
        )
    log(f"users={len(users)} legacy_availability={len(availabilities)} (stored in users.profile)")

    # 2. tournaments
    tournaments = src_rows(
        "SELECT id, created_at, updated_at, name, short_name, guild_id, guild_invite, icon, "
        "cover, banner, colors, tagline, format, portal_theme, is_verified FROM tournaments ORDER BY id"
    )
    tournaments_by_id: dict[int, dict[str, Any]] = {}
    for row in tournaments:
        tid = as_int(row["id"])
        tournaments_by_id[tid] = row
        add("tournaments", tid, tid)
        settings = rewrite_json({
            "format": row.get("format"),
            "tagline": row.get("tagline"),
            "guild_invite": row.get("guild_invite"),
            "icon": rewrite_url(row.get("icon")),
            "cover": rewrite_url(row.get("cover")),
            "banner": rewrite_url(row.get("banner")),
            "portal_theme": parse_json(row.get("portal_theme"), {}),
            "is_verified": row.get("is_verified"),
        })
        statements.append(
            "INSERT INTO tournaments (id, guild_id, name, short_name, description, logo_url, "
            "rules, settings, active, created_at, updated_at) VALUES ("
            + ", ".join([
                str(tid),
                sql_literal(str(row["guild_id"]) if row.get("guild_id") is not None else ""),
                sql_literal(str(row.get("name") or f"tournament-{tid}")[:128]),
                sql_literal(str(row.get("short_name") or row.get("name") or f"t{tid}")[:32]),
                sql_literal(row.get("tagline")),
                sql_literal(rewrite_url(row.get("icon"))),
                json_literal({}),
                json_literal(settings),
                "TRUE",
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ])
            + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"tournaments={len(tournaments)}")

    # 3. editions + one default phase each
    editions = src_rows("SELECT * FROM editions ORDER BY id")
    editions_by_id: dict[int, dict[str, Any]] = {}
    for row in editions:
        eid = as_int(row["id"])
        tid = as_int(row.get("tournament_id"))
        if tid not in tournaments_by_id:
            continue
        editions_by_id[eid] = row
        add("editions", eid, eid)
        index = as_int(row.get("index"), 1)
        short_source = str(tournaments_by_id[tid].get("short_name") or "ED")
        settings = rewrite_json({
            "kind": row.get("kind"),
            "tagline": row.get("tagline"),
            "guild_id": row.get("guild_id"),
            "guild_invite": row.get("guild_invite"),
            "discordSetup": parse_json(row.get("discord_setup"), {}),
            "is_verified": row.get("is_verified"),
            "legacy_portal_layout": parse_json(row.get("portal_layout"), {}),
            "legacy_portal_home": parse_json(row.get("portal_home"), {}),
        })
        statements.append(
            "INSERT INTO editions (id, tournament_id, \"index\", name, short_name, status, "
            "gamemode, win_condition, team_size, team_roster, team_formation_mode, min_rank, "
            "max_rank, countries, portal, registration_opens_at, registration_closes_at, "
            "starts_at, ends_at, ladder_enabled, feeds_into_division_ids, guild_overrides, "
            "colors, settings, version, created_at, updated_at) VALUES ("
            + ", ".join([
                str(eid), str(tid), str(index),
                sql_literal(str(row.get("name") or f"edition-{eid}")[:128]),
                sql_literal(f"{short_source}-{index}"[:32]),
                sql_literal(row.get("status") or "draft"),
                sql_literal(row.get("gamemode") or "osu"),
                sql_literal(row.get("win_condition") or "score"),
                str(as_int(row.get("team_size"), 4)),
                str(as_int(row.get("team_roster"), 8)),
                sql_literal(row.get("team_formation_mode") or "captain"),
                sql_literal(as_int(row.get("min_rank"), 0) if row.get("min_rank") is not None else None),
                sql_literal(as_int(row.get("max_rank"), 0) if row.get("max_rank") is not None else None),
                json_literal(parse_json(row.get("countries"), [])),
                json_literal(portal_from_edition(row)),
                sql_literal(row.get("player_registration_start")),
                sql_literal(row.get("player_registration_end")),
                sql_literal(row.get("tournament_start_at")),
                "NULL", "FALSE",
                json_literal(parse_json(row.get("feeds_into_division_ids"), [])),
                json_literal({}),
                json_literal(parse_json(row.get("colors"), {})),
                json_literal(settings),
                "1",
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ])
            + ") ON CONFLICT (id) DO NOTHING;"
        )
        phase_id = 1_000_000 + eid
        add("phases", f"regular-{eid}", phase_id)
        statements.append(
            "INSERT INTO phases (id, edition_id, \"index\", name, type, status, settings, "
            "created_at, updated_at) VALUES ("
            + ", ".join([
                str(phase_id), str(eid), "0", sql_literal("Regular"),
                sql_literal("regular"), sql_literal("pending"), json_literal({}),
                sql_literal(row.get("created_at")), sql_literal(row.get("updated_at")),
            ])
            + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"editions={len(editions_by_id)} phases={len(editions_by_id)}")

    # 4. staff_members
    staff = src_rows(
        "SELECT id, created_at, updated_at, edition_id, user_id, roles, status, source, "
        "scope_type, region_codes, division_id, host_guild_id FROM staff_members ORDER BY id"
    )
    staff_count = 0
    for row in staff:
        eid = as_int(row.get("edition_id"))
        uid = as_int(row.get("user_id"))
        if eid not in editions_by_id or uid not in user_ids:
            continue
        sid = as_int(row["id"])
        add("staff_members", sid, sid)
        staff_count += 1
        active = str(row.get("status") or "").lower() in ("accepted", "active")
        statements.append(
            "INSERT INTO staff_members (id, edition_id, user_id, roles, permissions, "
            "scope_type, region_codes, division_id, host_guild_id, active, created_at, "
            "updated_at) VALUES ("
            + ", ".join([
                str(sid), str(eid), str(uid),
                json_literal(parse_json(row.get("roles"), [])),
                json_literal([]),
                sql_literal(row.get("scope_type")),
                json_literal(parse_json(row.get("region_codes"), [])),
                "NULL",
                sql_literal(row.get("host_guild_id")),
                "TRUE" if active else "FALSE",
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ])
            + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"staff_members={staff_count} (of {len(staff)})")

    # Legacy availability rows have no edition; attach them to the first
    # migrated edition and keep the original weekly slots in recurrence.
    default_edition = min(editions_by_id) if editions_by_id else 1
    availability_count = 0
    for row in availabilities:
        aid = as_int(row["id"])
        uid = as_int(row["user_id"])
        if uid not in user_ids:
            continue
        eid = as_int(row.get("edition_id")) if row.get("edition_id") is not None else default_edition
        if eid not in editions_by_id:
            eid = default_edition
        edition_row = editions_by_id.get(eid, {})
        add("user_availabilities", aid, aid)
        availability_count += 1
        starts_at = edition_row.get("registration_opens_at") or row.get("created_at")
        if edition_row.get("registration_closes_at"):
            ends_literal = sql_literal(edition_row["registration_closes_at"])
        else:
            ends_literal = f"({sql_literal(starts_at)}::timestamptz + interval '7 days')"
        meta = parse_json(row.get("meta"), {})
        if not isinstance(meta, dict):
            meta = {"raw": meta}
        extra_meta = {key: value for key, value in meta.items() if key != "overrides"}
        recurrence = rewrite_json({
            "legacy_id": aid,
            "legacy_round_id": row.get("round_id"),
            "weekly_slots": parse_json(row.get("slots"), []),
            "overrides": meta.get("overrides", []),
            "extra": extra_meta,
        })
        statements.append(
            "INSERT INTO user_availabilities (id, edition_id, user_id, starts_at, ends_at, "
            "timezone, recurrence, notes, created_at, updated_at) VALUES ("
            + ", ".join([
                str(aid), str(eid), str(uid),
                sql_literal(starts_at),
                ends_literal,
                sql_literal(row.get("timezone")),
                json_literal(recurrence),
                sql_literal(f"legacy availability #{aid}"),
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ])
            + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"user_availabilities={availability_count} (of {len(availabilities)})")

    # 5. rounds
    rounds = src_rows("SELECT * FROM rounds ORDER BY edition_id, \"index\"")
    round_count = 0
    mappool_to_round: dict[int, int] = {}
    for row in rounds:
        eid = as_int(row.get("edition_id"))
        if eid not in editions_by_id:
            continue
        rid = as_int(row["id"])
        add("rounds", rid, rid)
        round_count += 1
        if row.get("mappool_id") is not None:
            mappool_to_round.setdefault(as_int(row["mappool_id"]), rid)
        settings = rewrite_json({
            "code": row.get("code"),
            "type": row.get("type"),
            "status": row.get("status"),
            "best_of": row.get("best_of"),
            "enabled": row.get("enabled"),
            "legacy_mappool_id": row.get("mappool_id"),
            "duration_days": row.get("duration_days"),
            "protects_per_team": row.get("protects_per_team"),
            "bans_per_team": row.get("bans_per_team"),
            "pool_attempts": row.get("pool_attempts"),
            "scoring_mode": row.get("scoring_mode"),
            "teams_per_lobby": row.get("teams_per_lobby"),
            "stats_visibility": row.get("stats_visibility"),
        })
        statements.append(
            "INSERT INTO rounds (id, phase_id, \"index\", name, starts_at, ends_at, settings, "
            "created_at, updated_at) VALUES ("
            + ", ".join([
                str(rid), str(1_000_000 + eid), str(as_int(row.get("index"), 0)),
                sql_literal(str(row.get("name") or f"round-{row.get('index')}")[:96]),
                sql_literal(row.get("init_date")),
                sql_literal(row.get("end_date")),
                json_literal(settings),
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ])
            + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"rounds={round_count} (of {len(rounds)})")

    # 6. brackets
    brackets = src_rows("SELECT * FROM brackets ORDER BY id")
    bracket_count = 0
    for row in brackets:
        eid = as_int(row.get("edition_id"))
        if eid not in editions_by_id:
            continue
        bid = as_int(row["id"])
        add("brackets", bid, bid)
        bracket_count += 1
        statements.append(
            "INSERT INTO brackets (id, phase_id, name, type, state, created_at, updated_at) "
            "VALUES (" + ", ".join([
                str(bid), str(1_000_000 + eid),
                sql_literal(str(row.get("name") or "Bracket")[:96]),
                sql_literal(str(row.get("win_condition") or "single_elim")[:32]),
                json_literal(rewrite_json(parse_json(row.get("meta"), {}))),
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ]) + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"brackets={bracket_count} (of {len(brackets)})")

    # 7. mappools
    mappools = src_rows("SELECT * FROM mappools ORDER BY id")
    mappools_by_id: dict[int, dict[str, Any]] = {}
    for row in mappools:
        eid = as_int(row.get("edition_id"))
        if eid not in editions_by_id:
            continue
        mid = as_int(row["id"])
        mappools_by_id[mid] = row
        add("mappools", mid, mid)
        rules = rewrite_json({
            "min_difficulty": row.get("min_difficulty"),
            "max_difficulty": row.get("max_difficulty"),
            "average_difficulty": row.get("average_difficulty"),
            "creators": row.get("creators"),
            "include_nf": row.get("include_nf"),
            "mappack_url": rewrite_url(row.get("mappack_url")),
            "pack_status": row.get("pack_status"),
            "pack_storage_key": row.get("pack_storage_key"),
            "pack_set_ids": parse_json(row.get("pack_set_ids"), []),
        })
        statements.append(
            "INSERT INTO mappools (id, edition_id, round_id, name, status, rules, published, "
            "created_at, updated_at) VALUES (" + ", ".join([
                str(mid), str(eid), str(mappool_to_round.get(mid)) if mid in mappool_to_round else "NULL",
                sql_literal(str(row.get("name") or "Mappool")[:128]),
                sql_literal("published" if row.get("is_visible") else "draft"),
                json_literal(rules),
                "TRUE" if row.get("is_visible") else "FALSE",
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ]) + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"mappools={len(mappools_by_id)} (of {len(mappools)})")

    # 8. beatmaps (explicit slots with a stable per-mappool index)
    beatmaps = src_rows("SELECT * FROM beatmaps ORDER BY mappool_id, id")
    beatmap_index: dict[int, int] = defaultdict(int)
    beatmap_count = 0
    for row in beatmaps:
        mid = as_int(row.get("mappool_id"))
        if mid not in mappools_by_id:
            continue
        bid = as_int(row["id"])
        add("beatmaps", bid, bid)
        beatmap_count += 1
        beatmap_index[mid] += 1
        meta = parse_json(row.get("meta"), {}) or {}
        if not isinstance(meta, dict):
            meta = {"raw": meta}
        meta["legacy_index"] = row.get("index")
        meta["legacy_duration"] = row.get("duration")
        meta["legacy_beatmapset_id"] = row.get("osu_beatmapset_id")
        meta["added_by"] = {
            "id": row.get("added_by_id"),
            "name": row.get("added_by_name"),
            "avatar": rewrite_url(row.get("added_by_avatar")),
        }
        mods_raw = row.get("mods")
        mods = parse_json(mods_raw, [])
        if isinstance(mods, str):
            mods = [m for m in re.split(r"[\s,]+", mods) if m]
        if not isinstance(mods, list):
            mods = []
        statements.append(
            "INSERT INTO beatmaps (id, mappool_id, osu_beatmap_id, slot, \"index\", title, "
            "artist, difficulty, mapper, mods, star_rating, metadata, created_at, updated_at) "
            "VALUES (" + ", ".join([
                str(bid), str(mid), str(as_int(row.get("osu_beatmap_id"), 0)),
                sql_literal(str(row.get("beatmap_slot") or "NM1")[:16]),
                str(beatmap_index[mid]),
                sql_literal(row.get("title")),
                sql_literal(row.get("artist")),
                sql_literal(row.get("version")),
                sql_literal(row.get("creator")),
                json_literal([str(m) for m in mods]),
                str(float(row.get("difficulty_rating") or 0)),
                json_literal(meta),
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ]) + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"beatmaps={beatmap_count} (of {len(beatmaps)})")

    # 9. platform_members (keeps the owner/admin role)
    members = src_rows(
        "SELECT id, created_at, updated_at, role, active, user_id, roles FROM platform_members ORDER BY id"
    )
    member_count = 0
    for row in members:
        uid = as_int(row.get("user_id"))
        if uid not in user_ids:
            continue
        mid = as_int(row["id"])
        add("platform_members", mid, mid)
        member_count += 1
        statements.append(
            "INSERT INTO platform_members (id, user_id, role, permissions, active, created_at, "
            "updated_at) VALUES (" + ", ".join([
                str(mid), str(uid),
                sql_literal(str(row.get("role") or "member")[:32]),
                json_literal(parse_json(row.get("roles"), [])),
                "TRUE" if row.get("active") else "FALSE",
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ]) + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"platform_members={member_count} (of {len(members)})")

    # 10. team_workspaces -> synthetic legacy teams + workspaces.
    # The legacy rows have no edition/team, so they are attached to the first
    # migrated edition and flagged with source='legacy-workspace'.
    workspaces = src_rows("SELECT * FROM team_workspaces ORDER BY id")
    default_edition = min(editions_by_id) if editions_by_id else 1
    workspace_count = 0
    for row in workspaces:
        wid = as_int(row["id"])
        name = str(row.get("name") or f"Legacy team {wid}")[:96]
        slug = slugify(name) or f"legacy-team-{wid}"
        short = re.sub(r"[^A-Za-z0-9]", "", name)[:16] or f"T{wid}"
        captain = as_int(row.get("captain_user_id") or row.get("owner_user_id"), 0)
        captain_id = captain if captain in user_ids else None
        team_id = 2_000_000 + wid
        add("teams", f"workspace-{wid}", team_id)
        add("team_workspaces", wid, wid)
        workspace_count += 1
        team_settings = rewrite_json({
            "legacy_workspace_id": wid,
            "team_size": row.get("team_size"),
            "team_roster": row.get("team_roster"),
            "win_condition": row.get("win_condition"),
            "default_map_slots": parse_json(row.get("default_map_slots"), []),
            "qualifier_map_slots": parse_json(row.get("qualifier_map_slots"), []),
            "appearance": parse_json(row.get("appearance"), {}),
            "rounds": parse_json(row.get("rounds"), []),
            "meta": parse_json(row.get("meta"), {}),
        })
        statements.append(
            "INSERT INTO teams (id, edition_id, franchise_id, captain_id, name, short_name, "
            "logo_url, status, source, countries, editor_player_ids, settings, created_at, "
            "updated_at) VALUES (" + ", ".join([
                str(team_id), str(default_edition), "nextval('franchise_id_seq')",
                sql_literal(captain_id),
                sql_literal(name), sql_literal(short[:16]),
                sql_literal(rewrite_url(row.get("icon"))),
                sql_literal("forming"), sql_literal("legacy-workspace"),
                json_literal([]),
                json_literal(parse_json(row.get("member_user_ids"), [])),
                json_literal(team_settings),
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ]) + ") ON CONFLICT (id) DO NOTHING;"
        )
        ws_settings = rewrite_json({
            "legacy_name": name,
            "owner_user_id": row.get("owner_user_id"),
            "captain_user_id": row.get("captain_user_id"),
            "member_user_ids": parse_json(row.get("member_user_ids"), []),
            "team_size": row.get("team_size"),
            "team_roster": row.get("team_roster"),
            "win_condition": row.get("win_condition"),
            "external_tournament_name": row.get("external_tournament_name"),
            "default_map_slots": parse_json(row.get("default_map_slots"), []),
            "qualifier_map_slots": parse_json(row.get("qualifier_map_slots"), []),
            "appearance": parse_json(row.get("appearance"), {}),
            "rounds": parse_json(row.get("rounds"), []),
            "meta": parse_json(row.get("meta"), {}),
        })
        statements.append(
            "INSERT INTO team_workspaces (id, team_id, slug, settings, created_at, updated_at) "
            "VALUES (" + ", ".join([
                str(wid), str(team_id), sql_literal(slug[:64]),
                json_literal(ws_settings),
                sql_literal(row.get("created_at")),
                sql_literal(row.get("updated_at")),
            ]) + ") ON CONFLICT (id) DO NOTHING;"
        )
    log(f"team_workspaces={workspace_count} (of {len(workspaces)}), synthetic teams={workspace_count}")

    # 11. identity sequences must follow the explicit ids we just inserted
    for table in (
        "users", "tournaments", "editions", "phases", "staff_members", "rounds",
        "brackets", "mappools", "beatmaps", "platform_members", "user_availabilities",
        "teams", "team_workspaces",
    ):
        statements.append(
            f"SELECT setval(pg_get_serial_sequence('public.{table}', 'id'), "
            f"GREATEST(COALESCE((SELECT max(id) FROM public.{table}), 0), 1), "
            f"EXISTS(SELECT 1 FROM public.{table}));"
        )

    log(dst_batch(container, statements))

    if not DRY_RUN:
        counts: dict[str, int] = {}
        for table in TABLES:
            counts[table] = int(dst_scalar(container, f"SELECT count(*) FROM public.{table}"))
            log(f"target.{table}={counts[table]}")
        if counts.get("users") != len(users):
            log("WARNING: users count differs from source")
        if counts.get("tournaments") != len(tournaments):
            log("WARNING: tournaments count differs from source")

    os.makedirs(os.path.dirname(MAP_PATH), exist_ok=True)
    with open(MAP_PATH, "w", encoding="utf-8") as handle:
        json.dump(id_map, handle, indent=2, ensure_ascii=False)
    with open(REPORT_PATH, "w", encoding="utf-8") as handle:
        handle.write("\n".join(report) + "\n")
    log(f"wrote {MAP_PATH} and {REPORT_PATH}")


if __name__ == "__main__":
    main()
