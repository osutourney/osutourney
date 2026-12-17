# Commit messages

Format: **`type(scope): message`** (Conventional Commits).

| Type | Use |
|------|-----|
| `feat` | New capability or user-visible change |
| `fix` | Bug fix |
| `docs` | Documentation only |
| `refactor` | Internal change, no behavior change |
| `chore` | Tooling, deps, housekeeping |
| `test` | Tests only |
| `perf` | Performance |
| `ci` | CI/CD workflows |
| `build` | Build system / packaging |
| `style` | Formatting only |

- Prefer `feat(scope): …` when adding capability
- Scope names the area (`web`, `api`, `deploy`, `portal`, …)
- Imperative subject, no trailing period
- No `Co-authored-by` / AI trailers unless explicitly requested
- Never commit secrets

Conventions: [AGENTS.md](../../AGENTS.md) · [AI instructions](../../docs/ai/README.md) · [02 — Development](../../docs/ai/02-development.md).
