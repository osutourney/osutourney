# 08 — Security, audit & concurrency

Canonical detail: [docs/operations/security.md](../operations/security.md),
[docs/architecture/auth.md](../architecture/auth.md), and
[docs/architecture/audit-events.md](../architecture/audit-events.md).

## API / web baseline

- Strong `JWT_SECRET` (≥32 chars) and required `TOKEN_ENCRYPTION_KEY`;
  OAuth tokens encrypted AES-GCM at rest and redacted from AuditLog. Refresh
  denylist key: `auth:refresh:deny:{jti}`.
- Helmet + dual CORS: allowlist + credentials for trusted web/desktop origins;
  untrusted origins may be reflected only when the request has no session
  cookies (API key / client token / server-to-server). Rate limit
  (`apps/api/src/rate-limit.ts`): fixed 60 s window in Redis shared by every
  replica (one Lua INCR + PEXPIRE, key `ot:rl:<tier>:<id>:<window>`, tokens
  hashed), `RateLimit-*` headers and `Retry-After` on 429. Tiers: `/auth/*`
  30/min per IP, anonymous 60/min per IP, API key 60/min, client token 180/min,
  JWT 300/min, web server 300/min per visitor (uncached page renders) and 6000/min for
  its shared cache. Client token, API key and JWT buckets are keyed by a token that is not
  verified here, so all of them from one IP also share 1800/min. The IP is `CF-Connecting-IP` when the peer the proxy reports is a
  Cloudflare edge, else that peer (`apps/api/src/client-ip.ts`); headers sent by the client
  are never trusted. The web server identifies itself with `X-Web-Token` (`WEB_API_TOKEN`,
  same value in api and web; read at runtime, never `NEXT_PUBLIC_`) and forwards its
  visitor's proxy headers as `X-Visitor-*`. Without that variable every server render counts
  against one anonymous limit. Redis down → fail open, logged as
  `security.rate_limit.redis_down` (at most every 30 s). CSRF Origin/Referer on cookie
  refresh/logout. Guild integration keys (`ot_…`, SHA-256) authenticate
  read/write content in a Discord guild tournament scope; deny ops/billing/
  auth/Discord admin/Bancho/media. WS accepts JWT, API key (edition rooms in
  scope only), or anonymous edition guests. `/ops` and purchase-record
  surfaces use `@PlatformRoles`.
- Client tokens (`otc_…`, table `client_tokens`, SHA-256): read-only access
  to public data for partner editors (Miliastry). Sent as `X-Client-Token` or
  `Authorization: Bearer otc_…`; never cookies, never a `userId`. Allow-list
  only: `GET`/`HEAD` on `/site/*` and `/bbx/*` plus the `POST` search
  endpoints of `/site/*`; anything else is 403. Optional tournament list
  (`ApiKeyScopeGuard` checks tournament, edition and edition-owned ids; guild
  refs are refused for restricted tokens) and optional `allowed_origins`
  (403 on any other browser `Origin`). Created and revoked only from
  `/ops/client-tokens` by owner/operations; the secret is shown once; AuditLog
  `identity.client-token.create|revoke`.
- Uploads: size/extension/magic-byte checks; upload only via the media service.
- No secrets in `NEXT_PUBLIC_*`; web uses `credentials: 'include'`; never trust
  `x-user-id`; no token logging. Referee desktop/Vite uses Bearer + stored
  refresh JWT (`/auth/desktop/*`), not cookies — see
  [auth.md](../architecture/auth.md#desktop--referee-app-sessions).
- Swarm: Cloudflare proxied DNS with Full (strict) + Origin CA; Postgres/Redis
  never published; a checkout requires managing the tournament;
  `dev-login` and debug logging disabled in prod.
- Errors: services throw `DomainError` (`@osutourney/domain-kit`: `not_found`,
  `forbidden`, `invalid`, `conflict`, `unauthorized`, `upstream`) and the global
  `DomainErrorFilter` maps them to 404/403/400/409/401/502. Controllers do not
  write per-module error mappers and never throw a bare `Error` for expected
  failures. Genuine bugs and infra faults stay plain `Error` (500),
  logged as `http.unhandled`. Input that fails its zod schema answers 400
  `INVALID_INPUT` with the field names, so controllers just call `schema.parse`.
- User scope: `/user/*` takes the actor from the JWT; a `user_id` in the body is
  only accepted when it equals the caller (`actingUserId`). Team-scoped
  dashboard routes use `@TeamAccess({ from, source, level, staff })`
  (`captain` > `member`); a staff capability or tournament owner or host-guild admin may override.
  Overrides of someone else's availability, billing actions and cancelling a
  guild subscription are checked against the owner / guild access.
- Catalog search (`/catalogs/*`): only site entities (tournaments, editions,
  divisions, teams, players, users) are public; the rest returns only rows of
  editions where the caller has `ReadDashboard`. Rows are projected to display
  fields, never `settings`, `profile`, permissions or Discord ids.
- Operational endpoints (`POST /health/jobs`, `POST /bot-commands/registration`)
  require a platform role `owner` or `operations` (`@PlatformAdminOnly`).
- Dashboard: any user with Discord linked may create a tournament. `@RequireStaffCapability`
  resolves an edition; the tournament owner, the admins of its server (and platform members) pass
  without a staff row, which bootstraps the first edition. First edition create seeds `host`
  staff for the actor. When a request names an edition, its guild is read from
  that edition, never from a `guild_id` sent by the client. A write that names
  resources of two editions (path, query or body) is rejected, also with an API key. `ReadDashboard` on a
  tournament or guild is granted to active staff of any of its editions.
- Staff privileges: only a host, a server admin or someone who already manages everything can give or
  change `host`, `co-host` or `manageAll` (`StaffActorOptions` in `features/roster`).
- API keys of a disabled user stop working.
- `editions.settings.irc` never leaves the server: API responses and audit entries go through
  `withoutEditionSecrets`, and a PATCH of the settings cannot write it (`keepServerOwnedSettings`).

- Sign-in is osu!; a linked Discord is required to register or organize
  (`DiscordLinkedGuard`). OAuth callbacks must match the `auth_oauth_nonce`
  cookie: without it, a shared link could attach accounts across users.

## Audit and concurrency

- `audit_logs` is append-only in the database (migration `0038`): no update or delete, except
  the actor being cleared when an account is deleted. Correct a mistake with a new row.

General audit/observer/worker/LWW rules: [02 — Development](./02-development.md#mutations-jobs-concurrency).
Security-specific additions:

- JSON columns with several writers (`editions.settings`, `matches.result`, `lobbies.settings`,
  `users.profile`) are written by key (`mergeSettings`, `mergeMatchResult`, `mergeProfile`), never whole
  from a value read earlier. Generating a bracket holds an advisory lock per edition.
- Platform members, requests, staging access and contributors are audited with their actor. The last
  active owner cannot be removed or demoted, and a request is decided once.
- A staff request is authorized on one id and may name others: every id in path, body and query
  (tournament and guild included) has to belong to that scope (`StaffCapabilityGuard`). Moving a
  tournament to another guild takes administering it.
- Drafts change under a lock per lobby, license slots and credits under a lock per tournament, and a Paddle
  event is applied in one transaction.
- On a change that reaches a whole edition, the client cannot name the country or division it is
  checked against (`STAFF_EDITION_WIDE_KEY` marks the ones with no edition in the path).
- Staff applications never grant host or co-host, and an edition keeps a host even when two remove
  each other at once.
- Discord interactions are accepted only within 5 minutes of their signed timestamp.
- Rounds sync under a lock per division; a second team balance of an edition is refused while one runs.
- Messages to Discord built from user text send `allowed_mentions: { parse: [] }`.
- Never put OAuth tokens or secrets into audit payloads or logs.
- Redis leases (heartbeat) protect single-owner resources such as the Bancho
  IRC session ([07 — Bancho](./07-bancho-autoreferee.md)).
- Production Redis runs under a restricted ACL user: no admin or `@dangerous` commands.
  List keys with `SCAN`, never `KEYS`.
