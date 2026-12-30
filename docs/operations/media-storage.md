# Media storage and CDN

Uploads are stored in S3 through [Blobgate](https://github.com/lehenna/blobgate), which runs on the same server.
OsuTourney never sees the bucket credentials.

```
upload:  browser → api → worker (sharp → WebP) → api → Blobgate → S3
read:    browser → Cloudflare → cdn (nginx, disk cache) → Blobgate → S3
```

Blobgate has no anonymous reads, so the `cdn` service ([`deploy/cdn.conf.template`](../../deploy/cdn.conf.template))
adds a read-only token. It only answers GET and HEAD of one file, never listings, and keeps serving cached files if
Blobgate is down.

## Settings

| `PRODUCTION_ENV` | |
|---|---|
| `BLOBGATE_URL` | `http://blobgate:2563` |
| `BLOBGATE_APP` | Identifier of the app in Blobgate (`osutourney`) |
| `BLOBGATE_WRITE_TOKEN` | Used by `api` |
| `BLOBGATE_READ_TOKEN` | Used by `cdn` |
| `STORAGE_PUBLIC_BASE_URL` | `https://cdn.osutourney.com` |

In development `STORAGE_DRIVER=local` (default) writes to `STORAGE_ROOT` and the API serves `/uploads`.

## Blobgate setup

In its panel:

1. **Apps:** create `osutourney` on your bucket, with its own prefix.
2. **Users:** create `osutourney-api`, type Application, with **write** and **delete** on that app, and its token.
3. **Users:** create `osutourney-cdn`, type Application, with only **read**, and its token.

## Move files from another server

Paths are the same as on disk (`editions/…`, `team/icon/…`), so the URLs saved in the database keep working. Copy the
old media directory to your PC and drop its folders into the root of the app in the Blobgate panel. Leave out
`mappools` (generated, not public), `marketing` and `brand` (the web image has them).

## Notes

- Every upload gets a new random name, so the CDN caches for 30 days and browsers for 7. A file replaced by hand under
  the same name needs `docker service update --force osutourney_cdn` after emptying the `osutourney_cdncache` volume,
  and a purge in Cloudflare.
- A deleted replay is removed from storage. That needs the **delete** permission on the `osutourney-api` user;
  without it the file stays and the API logs `replay.file_not_deleted`. The CDN may serve a cached copy for 30 days.
- A replaced or removed image (branding, team and workspace art, mappool cover, a file that drops out of a
  library) is deleted when **no stored text mentions it**: settings, libraries, pages, sheets, shared templates,
  team sheets and comments are searched (`IMAGE_COLUMNS` in `apps/api/src/modules/media/media-sources.ts`). A new
  column that can hold an image URL goes in that list. A link copied outside the platform cannot be seen, and
  the CDN may serve its cached copy for 30 days. If the delete fails the API logs `image.release_failed`
  and the file stays.
- Appeal attachments are public to whoever has their unguessable URL.

## Portal media library

Staff with Customize Portal can upload block images into a per-portal library:

- `POST /dashboard/editions/:id/media` → stores under `editions.portal.mediaLibrary`
- `POST /dashboard/tournaments/:id/media` → stores under `tournaments.settings.portal.mediaLibrary`

Both return `{ url, portal }` and cap the library at 48 URLs.

## Optimization

Uploads run through **sharp** (WebP + resize by kind) in the `worker` service, so decoding a hostile or huge
image cannot take the API down. The API waits up to 10 s on the `media.optimize` queue; without an answer it
stores the upload as it came. See `@osutourney/media` and `apps/api/src/modules/media/image-optimizer.ts`.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
