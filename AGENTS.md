# AGENTS.md — OsuTourney AI instructions

Vendor-neutral entrypoint for **any** AI agent (Cursor, Claude Code, Codex,
OpenCode, IDE plugins, scripts) and for human contributors. Details live in
[docs/ai/](docs/ai/README.md) and the linked `docs/` pages — not here.

## Read protocol (keep context small)

1. Open [docs/ai/README.md](docs/ai/README.md) and pick **only the one topic**
   that matches this task (architecture, style, domain, web, ops, billing,
   bancho, security, or legal).
2. Open a linked `docs/architecture|web|operations|legal/…` page **only if**
   that topic points there or your change alters that behavior.
3. Do **not** load every `docs/ai/` topic, re-scan the whole tree, or invent
   parallel rule files (`.cursorrules`, extra `.mdc` dumps, CLAUDE.md copies).
4. Inspect the code you will change; treat unfamiliar files as user work.
5. Stay inside the task scope. When behavior or conventions change, update the
   matching `docs/` page (and the `docs/ai/` topic if the convention itself
   changed) in the same change.

## Non-negotiables

- **Separate processes:** `api` (HTTP), `ws` (Socket.io), `worker` (BullMQ),
  `bancho` (`BANCHO_ROLE`), `apps/web` (Next.js). No Socket.io on `api`, no
  heavy work on the request path.
- **V1 domain:** Editions + per-Edition Divisions; assignment state is SoT; no
  Season / Phase model / tryouts / promotion-relegation. Core hosting free;
  donations unlock automation.
- **Boundaries:** DDD layers in `packages/features/*` or `apps/*/src/modules/*`;
  DTOs in `contracts`, env in `config`, schema in `database`. Zod at edges;
  types via `z.infer`.
- **UI / i18n:** BEM + `@osutourney/tokens` / `@osutourney/ui`; **no Tailwind**;
  `en` + `es` always complete (`es` default).
- **Tests / release:** Vitest with mocked ports (no real Postgres/Redis in unit
  tests). Local build must pass before tagging a release.
- **License / secrets:** `LicenseRef-Osutourney-Community-1.0`; never commit
  secrets; no AI/Co-authored trailers unless asked. See
  [09 — Legal](docs/ai/09-legal.md).
- **Generated:** `packages/autoreferee/src/score/from-contracts.ts` — regenerate
  with `pnpm autoreferee:codegen-helpers`; never hand-edit.

Style (early returns, DRY, ports): [02 — Development](docs/ai/02-development.md).

## Tool-specific adapters

Editor folders are **thin pointers** to this file and `docs/ai/` — they must not
copy conventions. Cursor: keep only
[`.cursor/rules/ai-instructions.mdc`](.cursor/rules/ai-instructions.mdc).
Claude Code / Codex / OpenCode: point their instruction file here the same way
(one short pointer, no duplicated rule body).

When docs and code disagree, fix both in the same change.
