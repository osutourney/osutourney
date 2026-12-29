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
- A suggestion carries a private `note` (why, staff only) and a `comment` (what the map tests),
  which stays on the map once selected and is shown with it on the public pool. The dashboard form
  fills `comment` from the primary and secondary skill sets (up to two each).
- `GET /mappools/:id/map-ratings` gives each map its average stars and who gave what.
- A pool may aim at a size and a star rating (`rules.poolSize`, `rules.targetStarRating`); the
  dashboard shows both next to what the pool has, as cards or as a table.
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
  removes the file too (see [media storage](../operations/media-storage.md)).
- A replay renderer is out of scope (planned for later, once the system is stable).

## Phase 3 — Public feedback

- The feedback lives where it is about, never in a section of its own: the tournament Home has the
  average rating, the wall (comments, no rating) and one chip per played edition with its reviews;
  each edition Home has its reviews; each public mappool has its reviews (stars) and its list card
  the average.
- Signed-in users write. Nobody hides a comment; only its author deletes it. One rated review per
  user and subject, editable.
- When an edition completes, players, staff and followers get **one** Discord DM inviting them to
  review it (`survey_invites` unique per edition and user). The answer is the edition review.
- The tournament shows the average rating of its editions.

## Phase 4 — Follows and reminders

- A signed-in user follows a team, a player (by user, across editions) or a match, from the web
  (`/community/follows`) or `/follow` in Discord. News arrives by Discord DM.
- Team and player followers: date set or moved, reminder 15 minutes before, result, cancellation.
  Match followers: the same without the result. Qualifier lobbies count for the teams they list.
- The worker (`community.follows`, every minute) compares matches with `follow_states`, one row per
  user and match or lobby with what was last told. No path that edits a match needs a hook.
- What is told is stored before it is sent: a failure loses one message and never repeats one.
- A new follower is told only what changes from then on. A match deleted while its date is ahead
  counts as cancelled.
- Web buttons are on the public team and match pages. Following a player has no web button until
  the profiles of phase 5; in Discord it is `/follow player`.

## Phase 5 — Profiles and performance points

`@osutourney/ratings` derives everything from match history; its two tables can be dropped and
rebuilt at any time (worker `ratings.rebuild`, every 15 minutes).

- A match counts when it is completed, has a winner and both sides have player scores, in an
  edition that is `active`, `completed` or `archived`. Forfeits and qualifier lobbies do not count.
- Elo per player, starting at 1000. A side's strength is the mean of its players; the stake is
  `32 × weight × (1 − expected)`. Inside a side, scoring above the team mean wins more and loses
  less (factor between 0.5 and 1.5).
- Tournament weight, 0.6 to 1.6: registered players (up to +0.25 at 128), teams (+0.15 at 32),
  mean star rating of the pool maps (+0.4 from 4★ to 8★), verified tournament (+0.2).
- Results age, as in Fortnite Tracker's PR: what each match gave or took loses value gradually from
  the day it was played, playing or not. It is worth half after a year (`HALF_LIFE_DAYS`), a quarter
  after two. The rating is 1000 plus what every result is still worth.
- Two views: current calendar year (UTC), which starts again at 1000, and all time.
- Public: `/leaderboard`, `/users/:osuId` (with "Follow"), `GET /site/ratings/*`.
- "Verified" is `tournaments.verified_at`, set by platform staff in `/ops/tournaments/:id`. The
  badge used to be read from the tournament settings, which hosts can edit.

## Status

| Phase | State |
| --- | --- |
| 1, 1b | done: `mappool_suggestions`, `@osutourney/community`, `/community/*` and `/mappools/:id/suggestions` |
| 2 | done: `beatmap_replays`, `/mappools/:id/replays` |
| 3 | done: `/site/community/*`, tournament and edition Home, public mappool, worker `community.surveys` |
| 4 | done: `follows`, `follow_states`, `/community/follows`, `/follow`, worker `community.follows` |
| 5 | done: `@osutourney/ratings`, `/site/ratings/*`, `/leaderboard`, `/users/:osuId`, worker `ratings.rebuild` |

Decisions taken while building phase 1:

- A played map that leaves a pool keeps its row with `mappool_id` null and
  `retired_from_mappool_id` set, instead of a `retired_at` filter on every read: the many
  readers of a pool cannot show it by mistake, and results still point to it.
- "Played" means a score on it or a draft that names it (ban, pick, protect). Such a map cannot
  change its map, mods or slot; only its description.
- A pool with a played map cannot be deleted.
- `/community` takes signed-in people only, never API keys or client tokens.

Decisions taken while building phase 3:

- Public feedback is an edition module (`community`): a host switches it off like the others.
- Wall: any signed-in user. Mappool reviews: published pools only. Edition reviews: from the
  moment the edition is being played. Ten comments per minute per user.
- The survey is a Discord DM sent by the worker every five minutes to players with a team and
  active staff of editions that became `completed`. Editions already over when it shipped are not
  surveyed. An invite is recorded before sending: a failure never produces a second message.
  Followers of a team, player or match of the edition are part of the audience.

