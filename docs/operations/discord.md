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
- The invite asks for `DISCORD_BOT_PERMISSIONS` (manage channels and roles, view, send, history,
  embeds, files, public threads), never Administrator. Applying gives the bot its own overwrite on
  each channel it writes permissions to, so private channels stay open to it. In a linked channel
  that keeps its own permissions, the host has to let the bot in.
- The bot's role has to sit above the ones it hands out.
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
| team role | players of the team and its captain (created for teams of two or more) |
| `captain` | team captains |
| staff roles | active staff, by role |

Custom roles and `spectator` are assigned by hand. A change Discord refuses (a member who left the
server) is retried after an hour; at most 60 changes go out per run.

## Staff and schedule changes

The `jobs` worker watches the lobbies to be played (`staff_shifts`), whoever moved them:

1. A new time: each referee, streamer and caster of the lobby gets a DM with **I can** / **I can't**.
2. No answer two hours before: they are reminded and the hosts told.
3. **I can't**, or a role left empty (also from the website): the place is posted in
   `staff_announcements` with **Take it**. The first member with that staff role gets it, without
   approval, and the hosts are told. Without that channel the hosts get a DM.

Buttons arrive at `POST /discord/interactions`, as slash commands do.
