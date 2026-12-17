# `@osutourney/tokens`

Design tokens as CSS: platform palette, base reset, seasonal atmosphere vars,
and themed scrollbars (`--scrollbar-*` tied to `--primary`).

## Entries

| Import | Contents |
| --- | --- |
| `@osutourney/tokens/css` | `tokens.css` palette |
| `@osutourney/tokens/base.css` | reset + scrollbars |
| `@osutourney/tokens/seasonal.css` | `html[data-season]` washes / particles vars |

Usually pulled via `@osutourney/ui/styles.css`.

## Run alone

```bash
pnpm --filter @osutourney/tokens lint
```

License: `LicenseRef-Osutourney-Community-1.0`.
