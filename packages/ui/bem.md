# BEM conventions (`@osutourney/ui`)

## Naming

- **Block:** `btn`, `input`, `dialog`, `select`, `slider`, `sidebar`, `sheet`, `menu`, `card`, `kit-panel`, `kit-stack`
- **Element:** `kit-panel__header`, `dialog__title`
- **Modifier:** `btn--ghost`, `kit-panel--flush`
- **State:** `is-open`, `is-active`, `aria-*` / `data-*` where Base UI provides them

## Layers

1. `@osutourney/tokens` — CSS variables + base reset
2. `components/` — UI primitives (`btn`, `input`, `dialog`, …)
3. `kit/` — composition blocks (`kit-stack`, `kit-panel`, …)
4. App layouts / features — live in `apps/*`, not this package

## `cn()`

Concatenate conditional class strings only. No Tailwind merge.
