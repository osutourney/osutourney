# @osutourney/site-templates

Default [bbxlang](https://lehenna.github.io/bbxlang/es/) sheets of the public site: one `.bbx`
per edition view (`src/edition/<view>.bbx`, keys of `editionViewKeySchema`), the tournament hub
(`src/tournament/home.bbx`) and the `ot-*` component library they share (`src/components.bbx`).
A sheet staff publish for a view replaces its default template.

Templates read the `/bbx` context of their view ([docs/architecture/bbx-context.md](../../docs/architecture/bbx-context.md))
plus `t` (site catalog). They never compute: values arrive formatted.

```bash
pnpm --filter @osutourney/site-templates generate   # src/*.bbx → src/generated.ts (never hand-edit)
pnpm --filter @osutourney/site-templates build      # fails when generated.ts is stale
npx vitest run --root . packages/site-templates     # check(), roots, paths, actions, t.* keys
```

Rules: object props of components are `type=any`; close `[media-card]` and `[matchup]`; links to
the site are relative after rendering (`localizeHrefs` in the web app); new text goes to both
`packages/i18n/src/locales/{es,en}/site.json`.

More: [docs/architecture/site-pages-bbcode.md](../../docs/architecture/site-pages-bbcode.md).
