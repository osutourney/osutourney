# Database operations

- ORM: Drizzle; migrations via `drizzle-kit` in `packages/database`
- App uses `dbWrite` (commands) and `dbRead` (queries)
- Day one: both URLs may point at the same Postgres
- Later: primary + regional read replicas; only env URLs change
- **Migrations are forward-only** in CD; do not auto-revert schema on app rollback
- Idempotency table: `processed_events` (see schema)

Local:

```bash
pnpm db:generate
pnpm db:migrate
```

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
