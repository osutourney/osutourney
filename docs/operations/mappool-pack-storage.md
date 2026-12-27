# Mappool pack storage

The `mappool.generate-pack` worker writes generated metadata to:

`STORAGE_ROOT/mappools/<mappool_id>/pack.json`

In production `STORAGE_ROOT` is the `workerdata` volume. Packs are not public and do not go to Blobgate.
API processes only enqueue generation jobs and do not require write access to
this volume. Re-running the same mappool pack replaces its metadata file.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
