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
  cookies (API key / server-to-server). Rate tiers: API key 60/min per key,
  JWT 300/min per token, anonymous 60/min per IP, `/auth/*` 30/min per IP
  (in-process; not shared across replicas). CSRF Origin/Referer on cookie
  refresh/logout. Guild integration keys (`ot_…`, SHA-256) authenticate
  read/write content in a Discord guild tournament scope; deny ops/billing/
  auth/Discord admin/Bancho/media. WS accepts JWT, API key (edition rooms in
  scope only), or anonymous edition guests. `/ops` and donation-record
  surfaces use `@PlatformRoles`.
- Uploads: size/extension/magic-byte checks; upload only via the media service.
- No secrets in `NEXT_PUBLIC_*`; web uses `credentials: 'include'`; never trust
  `x-user-id`; no token logging. Referee desktop/Vite uses Bearer + stored
  refresh JWT (`/auth/desktop/*`), not cookies — see
  [auth.md](../architecture/auth.md#desktop--referee-app-sessions).
- Swarm: Cloudflare proxied DNS with Full (strict) + Origin CA; Postgres/Redis
  never published; donation checkout requires auth + guild selection;
  `dev-login` and debug logging disabled in prod.
- Dashboard: `@RequireStaffCapability` resolves an edition; Discord guild
  owners/admins (and platform members) may bootstrap tournament/edition
  create when no staff row exists yet. First edition create seeds `host`
  staff for the actor.

## Audit and events

- Mutations write AuditLog and/or emit DomainEvent. Side effects (WS broadcast,
  notifications, jobs) are handled by observers, not controllers.
- Workers write JobRun; idempotency uses a Redis lock plus `processed_events`
  keyed by `event_id`. Never process a queue in `api`/`ws` (producers only).
- Never put OAuth tokens or secrets into audit payloads.

## Concurrency

- Hot reads: `packages/coalesce` singleflight.
- Edits: last-write-wins via row `version`/`updatedAt`;
  reject stale client versions instead of silently overwriting.
- Redis leases (heartbeat) protect single-owner resources such as the Bancho
  IRC session; see [07 — Bancho](./07-bancho-autoreferee.md).
