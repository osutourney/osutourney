# Security baseline

Checklist for production (API / WS / Swarm). Sync with [AGENTS.md](../../AGENTS.md) and [08 — Security, audit & concurrency](../ai/08-security-audit.md).

| # | Control | Notes |
| --- | --- | --- |
| 1 | Auth JWT | Fail-closed `JWT_SECRET` in prod; WS accepts JWT, scoped API key, or anonymous edition guest; refresh jti denylist in Redis on logout/refresh |
| 2 | Secrets | Prod rejects weak JWT/DB defaults; `TOKEN_ENCRYPTION_KEY` required (32-byte base64) at boot |
| 3 | DB / tokens | Postgres/Redis overlay-only; OAuth tokens encrypted AES-256-GCM at rest; OAuth callback errors → 401/502/503 |
| 4 | HTTPS | Nginx Proxy Manager 80→443 (Force SSL); Cloudflare Proxied + **Full (strict)** + Origin CA certificate |
| 5 | Hashes | Guild API keys (`ot_…`) stored as SHA-256 with guild/tournament/`read|write` scope; encryption key required in prod |
| 6 | Validation | Zod parse at controllers; HTML sanitize on edition content paths |
| 7 | Rate limit / XSS | Redis tiers shared by replicas (see [08 — Security](../ai/08-security-audit.md)); set `WEB_API_TOKEN` so the web server is not one anonymous client; Helmet headers |
| 8 | Audit | Auth failures surface as 401; bad donation webhook signatures throw; prefer AuditLog for sensitive ops |
| 9 | Admin | `/ops` + donation-record surfaces gated with `requirePlatformRole` / `@PlatformRoles`; API keys never reach ops/billing/auth |
| 10 | SQL | Drizzle only on request path; `sql.unsafe` confined to migrations |
| 11 | CORS | Allowlist + credentials for trusted origins; reflect untrusted Origin only without session cookies (API key clients) |
| 12 | Headers | Helmet on API; HSTS in Nginx Proxy Manager |
| 13 | Cookies | `httpOnly`, `SameSite=Lax`, `Secure` in production |
| 14 | CSRF | Origin/Referer allowlist on cookie refresh/logout; cookie sessions blocked outside CORS allowlist |
| 15 | Uploads | 5MB limit, extension allowlist, magic-byte check; AV hook optional on host |
| 16 | Donations | $5 USD / 30d Paddle checkout; donor unlocks automation only; never trust client entitlement flags |
| 17 | No debug | `dev-login` blocked in prod; no `LOG_LEVEL=debug` in prod |
| 18 | Deps | CI runs `pnpm audit --prod --audit-level=high`. `pnpm.auditConfig.ignoreGhsas` may list rejected/advisory-only GHSAs (e.g. zod `GHSA-mrhx-c7xc-m3w5` while on zod 3; `GHSA-r9w7-75q6-r884`, cron-parser inside BullMQ 5: only reachable with cron patterns, and jobs repeat by `every`) |
| 19 | Unused deps | CI runs `pnpm knip` (advisory) |
| 20 | Exposure | No public Postgres/Redis; no OAuth tokens in audit payloads |

## Cloudflare

- Keep DNS **Proxied** for DDoS/WAF.
- SSL mode **Full (strict)** with Origin Certificate (`osutourney.com`, `*.osutourney.com`) uploaded to Nginx Proxy Manager.
- Cache: bypass `api` / `ws`; cache static/`cdn` only.
- Single server: Proxied A/AAAA → this manager.

### Cache Rules (bypass dynamic hosts)

In the Cloudflare dashboard → domain `osutourney.com` → **Caching** → **Cache Rules** → **Create rule**:

1. **Name:** `Bypass API WS`
2. **If incoming requests match…** → *Custom filter expression*:

```text
(http.host in {"api.osutourney.com" "ws.osutourney.com"})
```

3. **Then…** → *Cache eligibility* → **Bypass cache**
4. Deploy / Save

Optional second rule: cache only `cdn.osutourney.com` (or static asset paths) with a long Edge TTL when CDN exists.

## Region env

Secrets live in the GitHub environment `production`, limited to `main`. GitHub reaches the server only through Tailscale (`tag:ci`, port 22) with a key of its own.
