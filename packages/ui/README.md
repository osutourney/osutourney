# `@osutourney/ui`

React UI kit (Base UI primitives + BEM). Consumes `@osutourney/tokens`. **No
Tailwind.** Prefer kit components before one-off CSS in apps.

## Requirements

- React 19 peer (provided by `web` / `referee`)

## Run alone

```bash
pnpm --filter @osutourney/ui lint
# styles entry: @osutourney/ui/styles.css
```

## Content blocks

`src/kit` also has what a page *shows*, for the web, the dashboard and the referee app: `Hero`,
`PageHeader`, `SectionHeader`, `StatGrid`/`StatCard`, `Facts`, `ItemList`, `NavLinks`, `Matchup`,
`Message`, `FileLink`, `Timeline`, `TrackCard`, `MediaCard`, `EntityAvatar` and `LinkPagination`
(styles in `styles/content.css`).

- They take plain props and nodes: no data shapes of the API, no i18n, no router, no bbxlang.
- Texts are props (`previousLabel`…), links are `<a href>`, and they render on the server.
- Size follows their box (`Matchup` uses a container query), color follows the tokens.
- The public site draws the official bbxlang tags with them
  (`apps/web/src/features/site-pages/bbx-components.tsx`).

## Docs

- [UI shells](../../docs/web/architecture/ui-shells.md)
- [AI web/UI topic](../../docs/ai/04-web-ui-i18n.md)

License: `LicenseRef-Osutourney-Community-1.0`.
