# @osutourney/site-templates

Factory [bbxlang](https://lehenna.github.io/bbxlang/es/) sheets of the public site: one `.bbx`
per edition view (`src/edition/<view>.bbx`, keys of `editionViewKeySchema`), the tournament hub
(`src/tournament/home.bbx`) and the `ot-*` component library they share (`src/components.bbx`).
The API copies them to `site_templates` (what the site renders, edited in `/ops/site-templates`):
rows nobody edited follow these files, edited rows are kept. There is no generate step.

Templates read the `/bbx` context of their view ([docs/architecture/bbx-context.md](../../docs/architecture/bbx-context.md))
plus `t` (site catalog). They never compute: values arrive formatted.

```bash
npx vitest run --root . packages/site-templates     # check(), roots, paths, actions, t.* keys
```

Rules: object props of components are `type=any`; close `[media-card]` and `[matchup]`; links to
the site are relative after rendering (`localizeHrefs` in the web app); new text goes to both
`packages/i18n/src/locales/{es,en}/site.json`.

More: [docs/architecture/site-pages-bbcode.md](../../docs/architecture/site-pages-bbcode.md).
