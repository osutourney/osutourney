# Authentication

osu! is the sign-in provider. Start the flow at `GET /auth/osu`; the callback
validates a signed, ten-minute OAuth state plus the `auth_oauth_nonce` cookie
(the flow must finish in the browser that started it), upserts the user by osu!
id, and sets these HTTP-only cookies:

- `auth_access_token`: access JWT, 15 minutes by default
- `auth_refresh_token`: refresh JWT, 30 days by default

Cookies use `SameSite=Lax`, `Path=/`, and `Secure` in production. API clients may
send the access token as `Authorization: Bearer <token>`. Protected requests use
the JWT subject exposed by the API guard as `request.userId`; identity headers
such as `x-user-id` are not trusted.

## Guild integration API keys

Settings → API keys creates guild-scoped integration secrets (`ot_…`, stored as
SHA-256). Create/revoke requires Discord guild admin (same criterion as
`GuildAdminAccessService`). Each key binds to one `guild_id`, an access mode
(`read` | `write`), and either all tournaments in that guild or an explicit
tournament id list.

Clients send `Authorization: Bearer ot_…` or `X-Api-Key: ot_…`. Guards resolve
the key onto `request.auth` (`kind: 'apiKey'`) and `request.userId` (creator).
`ApiKeyScopeGuard` enforces guild/tournament scope; non-GET mutations need
`write` (site search POSTs count as read). Fixed deny list even for write:
`/ops`, billing, `/auth`, Discord admin (except interactions), Bancho, media
upload, notification enqueue, staging-access, and API-key CRUD.

Keys never start a browser session. WS accepts the same `ot_…` token and may
subscribe only to `edition:{id}` rooms whose tournament is in scope (no
presence, no lobby/staff/team rooms).

`POST /auth/discord/refresh` rotates both session tokens and
`POST /auth/discord/logout` clears both cookies (the paths predate osu! sign-in).
`GET /auth/discord` is an alias of the osu! sign-in for installed referee apps.

## Linked Discord

`GET /auth/discord/link` requires a session and links Discord to it. A linked
Discord is required (`DiscordLinkedGuard`, 403 with `code: DISCORD_REQUIRED`) to:

- register as a player, create a team, or apply as staff in an edition
- create a tournament or an edition

Players that a captain lists when creating a team need it too. Staff adding a
player from the dashboard is not gated.

Signing in with osu! never renews Discord tokens, so server-admin checks go
through `getDiscordAccessToken`, which refreshes expired tokens.

### Accounts created with Discord

Accounts from before osu! sign-in fall in two groups:

- **osu! already linked:** osu! sign-in opens the same account.
- **Discord only:** osu! sign-in creates a new account. Linking the old Discord
  moves the osu! identity into the old account, disables the new one, and
  switches the session (`identity.account.claim` in the audit log). It is
  refused with `authError=discord_in_use` when the old account has another osu!
  id or is disabled, or when the new account already has rosters, staff roles,
  donations or support tickets. While an old session is still open,
  `GET /auth/osu/link` links osu! directly.

## Desktop / referee app sessions

The referee client (`apps/referee`, Tauri or Vite on port 1420) does **not** use
cookie sessions. OAuth `returnTo` values that match the Tauri loopback
callback (`http://127.0.0.1:<port>/auth/callback`) or a desktop CORS origin
(`http://localhost:1420`, `tauri://localhost`, …) receive a one-shot
`desktopCode` query param instead of auth cookies.

- `POST /auth/desktop/exchange` `{ code }` → `{ accessToken, refreshToken }`
- `POST /auth/desktop/refresh` `{ refreshToken }` → new pair (old refresh JTI
  denylisted)

The app stores the refresh JWT in `localStorage` (and the OS keychain when
running under Tauri) and sends `Authorization: Bearer` on API calls. A full
page reload rehydrates via `/auth/desktop/refresh`.

Top-level `username` / `avatarUrl` remain the site-wide display fields (nav,
presence) and follow the osu! profile. Discord and osu! OAuth also persist provider-specific display data in
`profile.discordIdentity` and `profile.osuIdentity`. `GET /auth/me` projects
those as `discordUsername` / `discordAvatarUrl` and `osuUsername` /
`osuAvatarUrl` (osu! avatar falls back to `https://a.ppy.sh/{osuId}` when the
stored identity is missing). Settings → Account reads the projected fields so
each card shows the correct provider.

Operational configuration and provider callback URLs are documented in
[OAuth and web sessions](../operations/oauth.md).

## Dashboard staff vs Discord guild admin

Edition-scoped dashboard routes use `@RequireStaffCapability` and resolve an
`edition_id` from the request resource. A new tournament has no staff row yet,
so the guard also accepts its **owner**, the **owners/admins of its Discord
server** (`main_guild_id`) and active platform members. Creating a tournament
needs a linked Discord account; linking a server to it needs admin rights
there. Creating an edition bootstraps the actor as `host` staff so later
capability checks use the roster path.
