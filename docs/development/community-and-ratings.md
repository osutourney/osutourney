# Pool curation, community, follows and ratings

Design of the features requested on 2026-12-29, built in phases. Each phase ships alone:
forward-only migration, contracts, use cases, API, web, tests, deploy. Status is at the end.

## Phase 1 — Pool curation

- `beatmaps` stays what it is: the **selected** pool, and the only thing the public site shows.
  Nothing public changes.
- `mappool_suggestions`: maps proposed by poolers (slot and mods included). The same slot and the
  same map may be proposed many times. Ordered by the date they were added.
- One selected map per slot and number (the unique index already enforces it). Selecting over an
  occupied place answers `409` with the occupant; the client confirms with `replace: true`.
- A map that **was played** (a draft picked or banned it, or it has scores) is never deleted:
  replacing it needs a reason, retires the old row (`retired_at`) and keeps every result. Staff may
  ask to mark the affected matches for review. No score is ever removed automatically.
- Votes (`+1` / `-1`, one per user) on suggestions. The list shows total votes and the approval
  percentage.
- Dashboard: two sections, suggestions (full list, filtered by mod chips as in team sheets) and the
  selected pool.

## Phase 1b — Comments and votes, reusable

One module, `@osutourney/community`, knows threads and votes and nothing about mappools:

- `comments(subject_type, subject_key, parent_id, author_id, body, rating?, hidden_at, deleted_at)`
- `votes(subject_type, subject_key, user_id, value)`, unique per user and subject.
- Each subject type registers who may read and write it. A module adds a subject, never a table.

First subjects: `pool_map` (key `mappoolId:osuBeatmapId`, so the thread follows the map from
suggestion to pool; hosts, co-hosts, poolers, playtesters and replayers; never on the public site)
and `suggestion` (votes).

## Phase 2 — Replays

- Replayers and playtesters upload `.osr` files to a map of a pool.
- Only the header is read (no decompression): mode, map MD5, player, hit counts, score, combo,
  mods, date. Accuracy is computed from the counts.
- The MD5 must equal the checksum osu! reports for that beatmap; otherwise the upload is rejected.
- Files are stored under unguessable keys; the list and its links are for pool viewers only.
- Who uploads: replayers and playtesters (`uploadReplays`), plus hosts. Who deletes: the
  uploader or a host. The CDN serves a file to whoever has its random name; deleting a replay
  removes it from the platform but not yet from blob storage.
- A replay renderer is out of scope (planned for later, once the system is stable).

## Phase 3 — Public feedback

- Portal section "Community": tournament wall (comments, no rating), mappool reviews (stars,
  published pools only) and edition reviews (stars).
- Signed-in users write; staff hide. One rated review per user and subject, editable.
- When an edition completes, players, staff and followers get **one** Discord DM inviting them to
  review it (`survey_invites` unique per edition and user). The answer is the edition review.
- The tournament shows the average rating of its editions.

## Phase 4 — Follows and reminders

- `follows(user_id, target_type: team|player|match, target_id)`, from the web and Discord commands.
  Button text: "Notify me" / "Avisarme".
- Followers of a team or player get: match scheduled or moved, reminder 15 minutes before, result,
  cancellation. Followers of a match get the reminder, time changes and cancellation.
- A worker sweep compares matches against what was already sent (`follow_deliveries` unique per user
  and event), so it is idempotent and needs no hook in every path that edits a match.

## Phase 5 — Profiles and performance points

- Global profile per user: tournaments played, matches, results, scores.
- Rating: team Elo (expected result from the average rating of each side), adjusted by individual
  score share. Recomputed from match history in date order, so it is deterministic and can be
  rebuilt after a rule change.
- Tournament weight scales every change: registered players, teams, average pool star rating,
  badge/verified flag.
- Inactivity decays the rating towards the starting value; the decay is computed when read.
- Two views: current year and all time.

## Status

| Phase | State |
| --- | --- |
| 1, 1b | done: `mappool_suggestions`, `@osutourney/community`, `/community/*` and `/mappools/:id/suggestions` |
| 2 | done: `beatmap_replays`, `/mappools/:id/replays` |
| 3 | done: `/site/community/*`, `tournaments/:id/community`, worker `community.surveys` |
| 4 | pending |
| 5 | pending |

Decisions taken while building phase 1:

- A played map that leaves a pool keeps its row with `mappool_id` null and
  `retired_from_mappool_id` set, instead of a `retired_at` filter on every read: the many
  readers of a pool cannot show it by mistake, and results still point to it.
- "Played" means a score on it or a draft that names it (ban, pick, protect). Such a map cannot
  change its map, mods or slot; only its description.
- A pool with a played map cannot be deleted.
- `/community` takes signed-in people only, never API keys or client tokens.

Decisions taken while building phase 3:

- The community section is an edition module (`community`): a host switches it off like the others.
- Wall: any signed-in user. Mappool reviews: published pools only. Edition reviews: from the
  moment the edition is being played. Hosts and guild admins hide comments; ten comments per
  minute per user.
- The survey is a Discord DM sent by the worker every five minutes to players with a team and
  active staff of editions that became `completed`. Editions already over when it shipped are not
  surveyed. An invite is recorded before sending: a failure never produces a second message.
  Followers join the audience with phase 4.

