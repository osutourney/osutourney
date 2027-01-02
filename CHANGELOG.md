# Changelog

## 1.28.0

- Servers that already have the Discord bot must authorize it again (or give its role "Mention everyone, here and all roles") so role pings notify. It never pings everyone.
- The Discord application needs its interactions endpoint URL set for commands and buttons to answer.
- Discord messages are embeds with templates you can edit per edition, with preview and test send.
- New in Discord: match notices from the referee views, a live match card, a weekly digest (off by default), mappool, advancement and champion announcements, and "Remind me" buttons. Live card, stream started, champion and mappool posts are on by default.
- Draft: optional second ban phase, team colors, editable entries, and the score follows the map winners.
- A public Events page, reminders on match cards, and subscribing to the calendar no longer leaves the page dimmed.
- A full screen sheet editor with highlighting, formatting, errors and a real preview.
- Password fields, dialog buttons and mappool order fixed in the desktop referee.
- The bancho worker no longer needs the Redis KEYS command.
- Bancho restarts to take this version.
- All server apps and the desktop referee share version 1.28.0.

## 1.27.0

- Staff events: announce showcases, seed reveals or anything else, with reminders, notices when they start or move, links, Discord events and channel announcements, and a calendar file.
- The teams of a match can be changed by hand.
- Any number of commentators, and substitute referees and streamers. Substitutes are told when someone leaves, and overlapping matches are marked.
- Autoreferee lobbies invite the streamer, who can also ask for it while the match is running.
- Stream and video links on matches, showcase and stream links on mappools, shown on the public site.
- A server that invited the bot without Administrator has to give it "Manage events" and "Create events".
- Migration `0043`.
- Bancho restarts to take this version.
- All server apps and the desktop referee share version 1.27.0.
- 1.26.0 was never published on its own: its changes, listed below, ship with this release.

## 1.26.0

- Discord: roles follow registration, screening, team, captaincy and staff, and are given again if lost; channel permissions are written by the setup.
- Discord: staff get a DM when a lobby gets a new time, and a released place can be taken from the server.
- Discord: the bot invite no longer asks for Administrator, the setup only accepts roles and channels of the tournament's server, and applying it again does not duplicate anything.
- Security: staff actions are checked against every edition they name, and protected paths apply whatever the letter case.
- Draft mappools no longer show their maps to staff who should not see them yet.
- Bancho only uses the fake connection when asked to, and production refuses to start with `BANCHO_FAKE=1`.
- The desktop referee no longer accepts line breaks in what it sends to IRC.
- Migration `0042`.
- Bancho restarts to take this version.
- All server apps and the desktop referee share version 1.26.0.
- Runtime: Node 26 LTS, Bun 1.5 and pnpm 12; dependencies on their latest compatible releases.

## 1.25.0

- Editions can use a single division or several; one is now the default.
- Clearer public site, lists and organizer defaults, and division and match files for the streaming client.
- Migration `0041`.
- Production is built and deployed from the deployment panel.
- Bancho restarts to take this version.

## 1.24.1

- Removes the temporary sign-in used to check 1.24.0 in production.
- Bancho stays on 1.24.0, so live matches are not interrupted.

## 1.24.0

- Uploaded images are processed outside the API, so a very large or broken one cannot affect the rest of the site.
- Invitation messages to a team or team sheet no longer delay the invitation itself.
- A change to a tournament made with the Discord bot now shows on its pages right away.
- Internal: each process reads only its own settings; domain logic, database tables and web features no longer depend on each other in circles.
- Bancho restarts to take this version.
- All server apps and the desktop referee share version 1.24.0.

## 1.23.1

- Old independent sheets show the title of their maps again instead of an internal id.
- Removes the temporary sign-in used to check 1.23.0 in production.
- Bancho stays on 1.23.0, so live matches are not interrupted.

## 1.23.0

- Team sheets and workspaces show who is viewing and update live again: the web signs into the realtime server with a short ticket. Admins of the host server can follow team rooms.
- Deploys copy the database before migrating.
- Migration `0035_lobby_members`.
- Internal: features split into domain and application folders, and the referee stylesheet by area.
- All server apps and the desktop referee share version 1.23.0.

## 1.22.1

- Removes the temporary sign-in used to check 1.22.0 in production.
- Bancho stays on 1.22.0, so live matches are not interrupted.

## 1.22.0

- Live pages: the public lobby, match, bracket and mappool views update for visitors. Team rooms are only open to the team and the staff of its edition.
- Draft: no more picks are asked once a series is decided, and the draft follows the team size of the edition.
- Discord: role changes are tried again when Discord cannot answer, and the roles of the roster are applied by the worker.
- Lobbies and editions: saving settings no longer erases what Bancho or the server wrote meanwhile, and two changes to the teams or staff of a lobby keep both.
- Donations: a lapsed donation now gets its grace notice.
- Mappack: saving the rules of a pool no longer loses its zip.
- Deploys: one image per process, only what changed restarts, and Discord and ratings run as their own services.
- Migrations `0033_outbox` and `0034_columns`.
- All server apps and the desktop referee share version 1.22.0.

## 1.21.0

- Mappools: see a pool as cards or as a table, set the size and star rating it aims at, propose maps with a private note and what they test, and see who rated each map.
- Mappools: maps can be suggested and voted before they enter the pool, one map per slot; played maps are never lost. Replays can be uploaded to each map.
- Mappack: a pool is downloaded as one zip again. A pack that could not be queued can be asked again.
- Community: comments and ratings on maps, pools and editions, inline reply and edit, and a survey once an edition ends.
- Players: profiles with performance points, and following teams, players and matches with Discord reminders.
- Bancho: `!panic` hands the room back to the autoreferee.
- Security and reliability: the API authorizes every id a request names, private notes stay out of public pages, and concurrent actions no longer lose results or payments.
- Migrations `0027_pool_curation` to `0032_mappacks`.
- All server apps and the desktop referee share version 1.21.0.

## 1.20.0

- Hosting: runs on a new server. Images are built once in GitHub Actions and deployed over Tailscale, without interrupting the site.
- Uploads: images are stored through Blobgate instead of directly in S3.
- Backups: the database is copied every day to S3, keeping the last 7 days and one copy per month.
- All server apps and the desktop referee share version 1.20.0.

## 1.19.0

- Public site: every page is made only of official bbxlang components (0.8.0), drawn with our own design system. Changing anything in a page makes it custom, and the editor has a simple Insert button.
- Security: the IRC credentials of an edition are no longer returned by the API or kept in new audit entries, only hosts and server admins can grant full staff permissions, and API keys of disabled users stop working.
- Matches: simultaneous changes to a match, lobby, edition or team sheet no longer erase each other. Generating a bracket twice at once no longer duplicates it.
- Brackets: correcting a result checks only the matches it feeds, and saving a second grand final again keeps its winner.
- Schedules: automatic scheduling respects lobbies already booked, and the date of a match follows its lobby.
- Autoreferee: reads slots without the map and names with spaces.
- Referee: `!mp set` follows the configured team mode and win condition. The desktop app links a new room only to the match that asked for it, joins its channels again after reconnecting and shows why a login was refused.
- Availability: the timezone can be changed, and a whole day can be marked as unavailable.
- Rounds: dates are edited in the timezone of the edition and can be removed.
- Team sheets: typing is no longer lost when someone else saves or when leaving the page.
- Donations: every month paid gives at least 30 days.
- All server apps and the desktop referee share version 1.19.0.

## 1.18.0

- Formats: the edition wizard starts from a format (traditional, groups + bracket, suiji tiers, captains draft or custom), previews it before saving, and the public site explains it to players.
- Brackets: double elimination builds the right losers rounds, takes teams straight into losers and can reset the grand final. Brackets with progress are left alone.
- Qualifiers: seeds count every lobby of the round, by team.
- Groups: a real group stage, with pots or snake, tiebreakers, and who goes to winners or losers.
- Suiji: tiers with slots per team, BWS, frozen stats, player bans, and lineup checks by the autoreferee, which now follows the ban and protect order of the rules.
- Captains draft: live room with timer, pause, undo and a read-only view for streams.
- Teams: joining one always needs an invite, and the roster size is enforced.
- Reveals are removed; team seeds are exported as CSV or JSON for custom reveals. The `reveals` tables stay in the database, unused.
- Discord: notices and slash command answers follow the language of the tournament, with dates in the time zone of each reader.
- Team sheets: players of the edition team can no longer be removed from the sheet, only guests.
- Migrations `0023_beatmap_mod_stars` to `0026_match_score_beatmaps`.
- Deploy: Redis keeps its data in a volume. Donations need `PADDLE_CLIENT_TOKEN` in `usa.env`.
- All server apps and the desktop referee share version 1.18.0.

## 1.17.1

- Team sheets: map covers show again, also on maps added before; the add-maps dialog shows them as backgrounds, selects all at once and marks the maps already in the round.
- Team sheets: "Copy !mp" uses the osu! beatmap id instead of ours, and a map keeps its title after a vote, comfort or lineup.
- Team sheets: tabs are Team and Scores, round tabs drop the counter, and mod filters use the slot colors.
- All server apps and the desktop referee share version 1.17.1.

## 1.17.0

- Team sheets: opening or saving one no longer fails with an internal error (event versions overflowed their column); events are now numbered per entity.
- Team sheets: redesigned scores screen: rounds as tabs, your column next to the maps, compact Ban / Protect / Pick, teammates' comments in view, and one card per map on phones.
- Team sheets: independent sheets name their own rounds and add maps by osu! link or ID; match imports recognize their maps and members.
- Team sheets: "Generate Lineup" works on the main sheet, uses each player's comfort and reads accuracy as a 0-1 fraction; it says so when there is nothing to generate.
- My teams: one paginator for the whole list.
- All server apps and the desktop referee share version 1.17.0.

## 1.16.0

- Public site: the language chosen in the tournament settings applies to all its pages, whatever the URL says; "each visitor's own" keeps following the visitor.
- Public site: sheets are database records (`site_templates`, migration `0022_site_templates`): shared templates edited in `/ops/site-templates`, and a copy only for the editions that change theirs. They look like the previous portal.
- Speed: tournament cards take 7 queries instead of 69, server reads stay inside the network, pages arrive with their data, and navigation keeps the shell in place.
- Web: staff messages, realtime and the sheet renderer load only where they are used.
- API: Discord guild lookups answer from cache while they refresh; visitors without a session skip the refresh request.
- Deploy: `WEB_API_TOKEN` must be set in `usa.env`.
- All server apps and the desktop referee share version 1.16.0.

## 1.15.0

- Public site: edition and tournament pages render from bbxlang sheets (default templates or the ones staff publish) instead of the React portal; new `about` and `rules` pages, listed in the nav once published.
- API: `/bbx/*` data contexts and read-only client tokens (`otc_`) for partner editors, managed from `/ops` (migration `0021_client_tokens`).
- Security: realtime events only say which entity changed, never its row; clients refetch through the API. Integrations that read rows from WebSocket events must do the same.
- Security: Discord guild admin access is checked against the guild that owns the edition, never one sent by the client.
- API: rate limit by real visitor address behind Cloudflare; set `WEB_API_TOKEN` (api and web) so server-rendered pages have their own limit.
- API: invalid input answers 400 naming the field; audit entries always carry the actor and edition.
- Stats: accuracy is read in one unit whatever its origin.
- Web: statuses, UI kit texts, country names and dates follow the site language; tournaments can leave the language automatic.
- Tests: every package runs its tests through turbo (24 were skipped silently).
- Referee desktop: sign in with osu! instead of Discord.
- All server apps and the desktop referee share version 1.15.0.

## 1.14.0

- Web UX simplification across forms, flows and settings: compact Section → PropGrid layouts, help behind a "?" hint, steppers / segmented controls / chip toggles instead of long inputs, one save bar shown only when there are changes, and advanced options collapsed by default.
- Web: round detail and rounds list, registration (choose a path, then one form, with image pickers), edition setup wizard (footer submit), mappool dialogs and user settings (single page instead of tabs) rebuilt on that pattern.
- Web: edition / tournament card redesigned (tall banner, large icon, plain-text facts, staff avatar stack, phase + Details bar), shared by the directory, dashboard, my tourneys and my teams.
- API: edition and directory cards send `staff` + `staff_count` (all staff ranked host → co-host → … via `rankStaffForCard`, up to 12) instead of `hosts` / `participants`; the directory no longer queries players per card.
- Web: list filter selects always show the active value, and the directory keeps previous results while a filter loads.
- UI kit: `OptionCards`, `ImagePicker`, `sr-only` utility; `CardActionBar` no longer clips the phase dot.
- Referee desktop: local edition editor, IRC connection dialog and rules panel moved to the compact form pattern.
- Tests: updated stale `site-theme` and autoreferee failover tests to the current contracts.
- All server apps and the desktop referee share version 1.14.0.

## 1.13.0

- Referee desktop: local editions (offline tournaments, mappools, lobbies and matches).
- Web: dashboard and portal UX refactor; removed unused legacy components (lobby panels, sheet overview/lineup editors, JSON inspector, domain hint, map-slots editor) and ~1,100 lines of dead CSS.
- Referee: removed unused legacy draft-slot select and manual-score dialog.
- Competition: removed unused `draft-order` domain module.
- All server apps and the desktop referee share version 1.13.0.

## 1.12.0

Baseline cut after monorepo release simplification:

- Server deploy: push to `main` rebuilds only apps whose `package.json` version bumped
  (`scripts/versioned-apps.sh` → GHCR → `deploy.sh app:ver …`).
- Global git tags `v*` are for changelog cuts and Referee desktop Releases only
  (stable updater channel remains `referee-latest` / `latest.json`).
- Per-app image tags; `deploy/releases/current` records `api=…` / `web=…` lines.
