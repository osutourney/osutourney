# @osutourney/site-templates

Factory [bbxlang](https://lehenna.github.io/bbxlang/es/) sheets of the public site: one `.bbx`
per edition view (`src/edition/<view>.bbx`, keys of `editionViewKeySchema`) and the tournament hub
(`src/tournament/home.bbx`).
The API copies them to `site_templates` (what the site renders, edited in `/ops/site-templates`):
rows nobody edited follow these files, edited rows are kept. There is no generate step.

Templates read the `/bbx` context of their view ([docs/architecture/bbx-context.md](../../docs/architecture/bbx-context.md))
plus `t` (site catalog). They never compute: values arrive formatted.

```bash
npx vitest run --root . packages/site-templates     # check(), roots, paths, actions, t.* keys
```

Rules: only official bbxlang tags (no `[component]`, `[style]` or `class=`): the web app maps them to
`@osutourney/ui`; close `[media-card]`, `[matchup]` and `[page-header]`; links to
the site are relative after rendering (`origin` option in the web app); new text goes to both
`packages/i18n/src/locales/{es,en}/site.json`.

More: [docs/architecture/site-pages-bbcode.md](../../docs/architecture/site-pages-bbcode.md).
