# Media storage and CDN (single server)

Production is **one Swarm**. Media lives on the host and is served by the stack `cdn` service (nginx) behind Cloudflare.

## Paths

| Setting | Default |
|---------|---------|
| `MEDIA_HOST_PATH` | `/var/lib/osutourney/prod` (bind source) |
| `STORAGE_ROOT` | same path inside api/worker |
| `STORAGE_PUBLIC_BASE_URL` | `https://cdn.osutourney.com` |
| `CDN_HOST` | `cdn.osutourney.com` |

Legacy layout under that root: `editions/icons|covers|banners/…`, `tournaments/…`. New uploads from `MediaService` use `edition/<kind>/<uuid>.webp` (etc.) under the same root.

## Stack

- Service **`cdn`**: nginx, read-only bind of `MEDIA_HOST_PATH` → Traefik `Host(CDN_HOST)`.
- **api** / **worker**: same bind (read-write) for uploads / mappool packs.
- Cloudflare: Proxied DNS for `cdn`; long Edge TTL OK. Bypass cache on `api` / `ws`.
- Marketing/brand landing assets (`apps/web/public/marketing`, `…/brand`) are also mirrored under
  `MEDIA_HOST_PATH` and routed on `WEB_HOST` via Traefik `cdn-static` (`/marketing`, `/brand`) so
  they stay reachable even if the Next standalone image mis-places `public/`. Keep those folders in
  sync when landing art changes; the web image still ships the same files for local/dev.

After switching from any ad-hoc CDN service: `docker service rm osutourney_cdn` then `./scripts/deploy.sh` so stack owns CDN. Env file: `deploy/env/usa.env`.

## Portal media library

Staff with Customize Portal can upload block images into a per-portal library:

- `POST /dashboard/editions/:id/media` → stores under `editions.portal.mediaLibrary`
- `POST /dashboard/tournaments/:id/media` → stores under `tournaments.settings.portal.mediaLibrary`

Both return `{ url, portal }` and cap the library at 48 URLs.

## Optimization

Uploads run through **sharp** (WebP + resize by kind). See `@osutourney/media`.

## Optional object storage

`STORAGE_DRIVER=s3|r2|minio` remains available if you later leave local disk; not required for single-server.

Conventions: [AGENTS.md](../../AGENTS.md) · [05 — Operations & delivery](../ai/05-operations.md).
