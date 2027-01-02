# Discord: setup, roles and staff notices

## Setup (dashboard → edition → Discord)

The model (catalog, presets, permissions) is `packages/rules/src/discord-setup.ts`.

| | Required (cannot be switched off) | Optional |
| --- | --- | --- |
| Roles | `host`, `referee`, `player` | the other staff roles, `screened`, `captain`, `disqualified`, `spectator`, custom |
| Channels | `announcements` | the rest of the catalog (including `staff_announcements`), custom |

- A stored setup gets new catalog entries switched off, so applying again creates nothing the host
  did not ask for.
- Applying creates what is missing and writes channel permissions on the channels with
  "apply permissions" on. It is on for channels the platform creates and off for linked ones, which
  keep theirs. Writing them **replaces** the overwrites of the channel.
- Removing an entry in the dashboard never deletes it on Discord.
- Saving and applying only accept ids of the tournament's server. A linked role cannot be
  `@everyone`, one that belongs to a bot or integration, or one that can manage the server.
  A saved id that no longer exists there is forgotten and created again.
- Applying saves each id as soon as Discord gives it, so a run cut halfway can be repeated, and
  only one runs at a time per edition. It also renames what the platform created. It does not
  reorder channels that already exist.
- Copying an edition drops the ids of what the platform created, so the copy creates its own;
  linked entries keep theirs.
- A custom role gets no channel permissions until the host sets them.
- The invite asks for `DISCORD_BOT_PERMISSIONS` (manage channels, roles and events, view, send, history,
  embeds, files, public threads, mention everyone, here and all roles), never Administrator. Applying gives the bot its own overwrite on
  each channel it writes permissions to, so private channels stay open to it. In a linked channel
  that keeps its own permissions, the host has to let the bot in.
- The bot's role has to sit above the ones it hands out.
- A role mention notifies only if the role is mentionable by anyone or the bot holds "Mention
  @everyone, @here and All Roles". No send path pings @everyone or @here: every one sends
  `allowed_mentions` without them and drops the role whose id is the server's.
- A server invited before a permission was added does not get it by itself, and the setup panel does
  not say it is missing: the host has to authorize the bot again with the dashboard's invite link (or
  turn the permission on for the bot's role). That covers "Mention @everyone, @here and All Roles" and,
  for the scheduled events, "Manage events" and "Create events".
- Servers that invited the bot before this keep Administrator until someone removes it in
  Server settings → Roles.

## Automatic roles

The `discord` worker compares, every minute, what each member should have in the editions still
running with what the bot gave them (`discord_member_roles`). It only takes back roles it gave, and
leaves those of finished editions.

| Role | Who |
| --- | --- |
| `player` | registered players who are not rejected, banned or withdrawn |
| `screened` | players who passed screening |
| `disqualified` | rejected or banned players |
| team role | players of the team and its captain (created for teams of two or more, once the setup has been applied) |
| `captain` | team captains |
| staff roles | active staff, by role |

Custom roles and `spectator` are assigned by hand. A change Discord refuses (a member who left the
server) is retried after an hour. Every six hours the bot gives again what it had given, in case it
was removed by hand or the member rejoined. About 60 changes go out per server per run.

## Staff and schedule changes

The `jobs` worker watches the lobbies to be played (`staff_shifts`), whoever moved them:

1. A new time: each referee, streamer and caster of the lobby gets a DM with **I can** / **I can't**.
2. No answer two hours before: they are reminded and the hosts told.
3. **I can't**, or a role left empty (also from the website): the place is posted in
   `staff_announcements` with **Take it**. The first member with that staff role gets it, without
   approval, and the hosts are told. Without that channel the hosts get a DM.
4. While others still hold the role, nothing is posted: they are the substitutes and get a DM.

Buttons arrive at `POST /discord/interactions`, as slash commands do.

## Trying it on a test server

Before a release that touches the setup, with a throwaway server and tournament:

1. Invite the bot from the dashboard: the consent screen must not list Administrator.
2. Apply the default setup: private channels exist and the bot can post in them.
3. Apply again: nothing is created twice.
4. Copy the edition and apply the copy: it creates its own roles and channels.
5. Link a role above the bot's role and apply: the error names that role.
6. Remove a given role by hand: it comes back within six hours.
7. Move a lobby with a referee who has DMs closed: check that the other staff still get their
   messages, that two hours before the hosts are told nobody confirmed, and the worker log for
   retries that never end.
