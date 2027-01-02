# 05 — Operations & delivery

Canonical detail: [docs/operations/](../operations/) and
[docs/architecture/operations-admin.md](../architecture/operations-admin.md).
Referee desktop multi-OS builds, NSIS/DMG packages, signed updater
(`referee-latest/latest.json`), and force-update policy:
[referee-desktop.md](../operations/referee-desktop.md)
(`.github/workflows/referee-desktop-release.yml` + `_referee-package.yml`,
global tags `v*` + `referee-latest`; Win x64 / Linux / macOS only).

## Local development

Commands are in [AGENTS.md](../../AGENTS.md#5-commands); full setup (ports,
`.env.local`, Discord callback) in
[getting-started.md](../development/getting-started.md).

## CI/CD

- `ci.yml` (pull requests and `main`): each package is built, linted and tested once, in the job that needs it:
  `image (server)`, `image (web)` or `checks` (the rest + helper drift, locales, Tailwind, audit; `pnpm knip` is
  advisory). Shared steps: `.github/actions/setup`.
- Deploys are made from the deployment panel, by release ([darsena](../operations/darsena.md)). A push deploys nothing.
- Releases are named after the version, `vX.Y.Z`, never `deploy-n`: how to bump and publish is in
  [release](../operations/release.md).
- A new server app goes in the root `Dockerfile` (`server` target), in `docker-compose.yml` and in `ci.yml`. What a
  package imports at runtime goes in its own `dependencies`.
- A new variable goes in `.env.example`; in `docker-compose.yml` only if it is the same in every environment.

## Pre-release verification

Before a release, the **local build must exit 0**
(not just an IDE typecheck):

```bash
pnpm install --frozen-lockfile
pnpm autoreferee:check-helpers
pnpm contracts:check
pnpm audit --prod --audit-level=high
pnpm i18n:check
pnpm exec turbo run build lint test typecheck
pnpm --filter @osutourney/web... build
pnpm --filter @osutourney/api... build   # when api/database/features/contracts change
pnpm --filter @osutourney/autoreferee test
pnpm --filter @osutourney/referee build  # Vite only; Tauri is the manual workflow
```

## Platform operations

- Roles: owner · operations · reviewer · technician · billing (purchases) ·
  support — distinct from edition staff. Surfaces: overview, directory,
  tournaments, guilds, licenses, members, requests, users, staging-access,
  client-tokens (`otc_` read tokens for partner editors; owner/operations).
  `/ops/licenses` lists credits and licenses by tournament. Gate with
  `@PlatformRoles` / `requirePlatformRole`.
- Discord setup, automatic roles and staff notices:
  [discord.md](../operations/discord.md). The layout lives in `rules/discord-setup`.
- When `DISCORD_BOT_PERMISSIONS` gains a permission (the last one: "Mention @everyone, @here and All
  Roles", for role pings), servers already invited must authorize the bot again; the setup panel does
  not report it.
- Discord messages: see [below](#discord-messages).
- Slash command answers (`packages/features/discord-bot/src/domain/replies.ts`, both languages) use the language
  of the tournament too; without one, the Discord language of who asks. A command returns a `Reply`
  (`say((t) => …)`), never a finished text. The rules of other packages speak English: add the Spanish of a
  new one that a command can hit to `domain-errors.ts`. Command names and descriptions stay in English.
- Discord slash commands: `GET /bot-commands` is the implemented catalog;
  API auto-syncs on boot when the catalog hash changes (`DISCORD_SYNC_COMMANDS_ON_START`);
  `POST /bot-commands/registration` is the manual override (platform owner/operations only). Commands act only on
  the current edition of the server and ask for the same staff capability as the dashboard. They go
  through the web use cases (`DiscordBotActions`, wired in `apps/api/src/modules/discord-bot`).
- osu! match import uses **client_credentials** (`OSU_CLIENT_ID` / `SECRET`)
  through `createOsuMatchFetcher`; never reuse a user identify token. Without
  credentials the import is link-only.
- Media: only through `@osutourney/media` (sharp → WebP) to Blobgate (S3); the `cdn` service serves the public
  reads at `STORAGE_PUBLIC_BASE_URL` ([media-storage](../operations/media-storage.md)). `STORAGE_DRIVER=local` is for development.

## Discord messages

Every message the bot writes on its own is an embed built from a template per edition and type, edited in
the dashboard under Discord > Messages (`GET`/`PUT dashboard/editions/:id/message-templates`, stored in
`settings.messageTemplates`, only what differs from the built-in one).

- One owner per layer: types and schema in `contracts/message-templates.ts`; renderer and built-in
  `es`/`en` defaults in `rules` (`message-templates`, `message-defaults`), shared by preview, bot and
  copy text. A new type is a new entry in `MESSAGE_TYPES`, its placeholders, defaults and data mapper.
- Language: the tournament's (`noticeLanguage`), `es` when it has none. Dates are Discord timestamps.
- `{{value}}` data is escaped; a line whose values are all empty is left out. Roles are mentioned only
  when the template writes them; players only by the match reminder.
- A type turned off is not sent.
- Match notices: `GET dashboard/competition/matches/:id/announcements` and `POST …/:notice` (lobby
  permission, audited, 60 s between sends). The POST records an outbox event; the `discord` worker posts
  it through `createChannelMessages` in the channel of the setup (`results`, `match_pings`, `streams`).
  Results and stream notices edit the bot's previous message; a reminder is always a new one.
- Slash command replies, billing and generic notices and the screening results (the host's own text)
  are not templates.
- Posts nobody sends (`discord` worker). Where each one goes: `rules/message-channels`.
  - `discord.posts` runs every 20 s, which is also the most often a card is edited. A match is "being
    played" when its draft runs, a map was scored or its status is a live one. Then it gets one card in
    `results`, edited only when it changes and closed as the results message, and, with a stream link, the
    "stream started" message once. An elimination match that ends is announced (champion; advancement is
    off by default). The weekly digest (off by default) goes out on its day and hour in the edition's
    timezone.
  - A pool made public is announced once (`mappool.released` outbox event).
- "Send test" (`POST dashboard/editions/:id/message-templates/test`, audited) posts the edited template
  with made-up values to a channel of the setup, pinging nobody.
- "Remind me" under a match message follows the match for the linked account that pressed it.
