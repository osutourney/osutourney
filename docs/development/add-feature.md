# Add a feature

1. Add/extend Drizzle tables in `packages/database/src/schema/` and export new ones from the writing module in `src/owners/`.
2. Create `packages/features/<name>` with:

```
domain/
application/   # one use case per file; early returns; audit/events
infrastructure/
```

3. Add Zod DTOs in `packages/contracts`.
4. Wire Nest module under `apps/api/src/modules/<name>` (and WS/worker if needed).
5. Mutating use cases → AuditLog and/or DomainEvent.
6. Heavy work → BullMQ + JobRun + idempotency.
7. Vitest for critical use cases.
8. Update `docs/architecture/inventory.md` to Done.
9. If you introduce a new convention, update [AGENTS.md](../../AGENTS.md) and the matching topic in [docs/ai/](../ai/README.md) (plus this doc) in the same PR.
