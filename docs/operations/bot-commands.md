# Bot commands

`GET /bot-commands?lang=en` is the source of truth consumed by help UIs.
`GET /bot-commands/registration` exports Discord Application Command payloads (typed options)
ready for PUT `/applications/{id}/commands`.
`POST /bot-commands/registration` (platform role `owner` or `operations`) pushes those payloads with the bot token
(`DISCORD_BOT_TOKEN` + `DISCORD_CLIENT_ID` as application id). Optional body
`{ "guildId": "…" }` registers guild-scoped commands for instant propagation;
omit it for global commands. Discord sends interactions to
`POST /discord/interactions`.

### Interactions Endpoint URL (Developer Portal)

In Discord → Application → **General Information** set:

`https://<api-host>/discord/interactions`

Discord validates with a signed PING. The API must have
**`DISCORD_PUBLIC_KEY`** (hex from that same page → Public Key) in the env and
be deployed before Save succeeds. Response is HTTP 200 `{ "type": 1 }`.

If validation fails: wrong/missing public key, API not redeployed, or Cloudflare
blocking Discord’s POST (check Security / WAF events).

## Automatic sync (production)

When `DISCORD_BOT_TOKEN` and `DISCORD_CLIENT_ID` are set, the **API** syncs slash
commands on startup (`DISCORD_SYNC_COMMANDS_ON_START`, default **on**). A Redis lock
so only one replica registers; a **catalog hash** in Redis skips Discord when the
catalog did not change (safe across restarts/deploys with the same code).

Optional `DISCORD_COMMANDS_GUILD_IDS` (comma-separated) also registers guild-scoped
commands for instant updates on those servers. You do **not** need to hand-register
commands in the Discord Developer Portal after each release.

To disable auto-sync (local experiments): `DISCORD_SYNC_COMMANDS_ON_START=0`.
Manual override anytime: `POST /bot-commands/registration`.

## Groups

- `help`: `help`
- `bot`: `ping`, `about`
- `verify`: `verify`
- `account`: `me`, `unlink`
- `tournament`: `list`, `get`, `create`, `update`
- `edition`: `list`, `get`, `create`, `open`, `close`
- `team`: `list`, `get`, `create`, `invite`
- `player`: `list`, `get`, `register`
- `staff`: `list`, `add`, `remove`
- `round`: `list`, `get`, `create`
- `mappool`: `list`, `get`, `publish`, `generate-pack`
- `bracket`: `list`, `get`, `create`
- `bracket-node`: `get`, `advance`
- `lobby`: `list`, `show`, `create`, `schedule`, `lock-scores`, `set-referee`,
  `claim-referee`, `leave-referee`, `set-osu-lobby`, `import-scores`
- `match`: `list`, `show`, `forfeit`
- `schedule`: `list`, `propose-lobby`, `join-lobby`, `switch-lobby`, `request`, `confirm`
Catalog commands have handlers in `DiscordBotService` (see `implementedBotCommandPaths`).
Edition-scoped handlers resolve the newest edition for the interaction guild through
guild → tournament → edition. Manage commands enforce staff permissions from the catalog.

## Adding a command

1. Add its metadata to `packages/features/discord-bot/src/application/bot-commands.catalog.ts`.
2. Add the route in `DiscordBotService.handleInteraction`; keep database work in the
   feature service, not the controller.
3. Validate interaction options at the edge and return ephemeral responses for private data.
4. Record the required permission in the catalog and enforce it before invoking the use case.
5. Add a catalog test and a handler test.

Guild role/channel proxy routes require `DISCORD_BOT_TOKEN`; when absent they return early
without contacting Discord.

## Discord role sync (edition setup)

When an edition Discord setup has been applied (role ids persisted), the platform assigns
member roles best-effort:

- **Staff approve / host add** → Discord roles mapped from `staff.roles[]` to setup keys
  (`host`, `referee`, …). Deactivate/reject removes them.
- **Player register** (API + `/player register`) → configured setup role with key `player`.
- **Join request** (`/team join <id>`, or the button on the team page): a registered free agent
  asks a team and its captain answers. It joins at once when the captain had already invited them.
- **Team create** (API + `/team create`) → creates a guild role named after the team, stores
  `teams.settings.discordRoleId`, and assigns it to captain/members with a linked `discordId`.

Missing `discordId`, disabled setup roles, or bot permission errors are skipped (logged) and
never fail the roster write.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
