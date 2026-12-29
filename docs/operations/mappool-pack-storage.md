# Mappool packs

"Generate pack" (dashboard, or `/mappool generate-pack` in Discord) queues `mappool.generate-pack`.
It needs an **active donation** and an edition that is not over.

## Storage: each set once

The worker downloads each beatmapset of the pool from a public mirror (`MAPPACK_MIRROR_URL`,
default `https://osu.direct/api/d`; osu! only serves downloads to signed-in people) and stores it as
`mappack/sets/<uuid>.osz`. `mappack_files` remembers it by set and by the date osu! last changed it
(and by sha256), so later packs, of any pool or tournament, reuse it instead of downloading or
storing it again. `mappool_pack_files` says which sets each pool's pack holds.

No zip is stored. `GET /site/mappools/:id/pack` puts it together while sending it (limit of 8 at a
time per API replica). Pools not yet published need the short-lived link of
`POST /mappools/:id/pack-link`. A pack with a map missing is never published; above 600 MB it is
refused.

## How long packs live

`mappool.sweep-packs` runs every hour:

| The edition | The pack |
| --- | --- |
| is `completed` or `archived` | dropped |
| lost its donation less than 7 days ago | `paused`: kept, not downloadable; renewing brings it back |
| lost its donation 7 days ago or more | dropped |

A dropped pack (or a deleted pool) releases its sets; a set no pack holds for an hour is deleted
from Blobgate, which needs the **delete** permission. The CDN may keep serving its copy of a deleted
file for up to 30 days, but its address is never given out.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
