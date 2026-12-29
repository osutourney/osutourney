# Mappool packs

"Generate pack" (dashboard, or `/mappool generate-pack` in Discord; donor feature) queues
`mappool.generate-pack`. The worker builds one zip with the `.osz` of every map of the pool and
stores it in Blobgate as `mappool/pack/<uuid>.zip`, so players download and import it at once.

- osu! only serves downloads to signed-in people: the sets come from a public mirror
  (`MAPPACK_MIRROR_URL`, default `https://osu.direct/api/d`; the set id is appended).
- The result is written to `mappools.rules`: `mappackUrl`, `mappackStatus`
  (`building`, `ready`, `failed`) and `mappackError`. The dashboard and the public pool show the
  download. A pack with a map missing is never published.
- A replaced pack is deleted when nothing stored mentions it (see
  [media storage](media-storage.md)). Packs above 600 MB are refused.
- The worker needs the Blobgate variables and the shared network (`docker-stack.yml`).

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
