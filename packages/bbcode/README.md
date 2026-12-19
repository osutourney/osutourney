# `@osutourney/bbcode`

Sandboxed BBCode for custom site pages: tolerant parser → AST → React elements.
No raw HTML is ever injected; text is escaped by React.

```ts
import { parse, renderToReact, coreRegistry } from "@osutourney/bbcode"

const ast = parse("[b]Hello[/b] [url=https://osu.ppy.sh]osu![/url]")
const node = renderToReact(ast, coreRegistry)
```

## Core tags

`b i u s color size center quote code spoiler list/[*] url img table/tr/td/th h1–h6 heading hr`

## Safety

- `url`/`img`: `http`/`https` only (no `javascript:`, `data:`, relative, credentials, whitespace/control chars). Links get `target="_blank"` and `rel="noopener noreferrer nofollow"`.
- `color`: `#hex` or a fixed named list. `size`: 50–200 (rendered as `%`). Anything else is dropped.
- No HTML / CSS / JS passthrough; unknown tags render as literal text.
- Limits (`DEFAULT_LIMITS`, overridable): 64 KB source, depth 24, 5000 nodes. When hit, `ast.truncated` is `true`.

## Parser behaviour

Never throws. Unknown tags and stray closers stay as text; unclosed tags close at end;
closing an outer tag closes inner ones. `[code]` is raw. Tag syntax: `[name]`, `[name=arg]`,
`[name key=value key2="v v"]`.

## Extending (e.g. form / button / modal)

```ts
import { coreRegistry, defineTag } from "@osutourney/bbcode"

const registry = coreRegistry.extend(
  defineTag({ name: "button", render: ({ key, node, children }) => <button key={key} data-action={node.attrs.action}>{children}</button> }),
)
parse(src, { registry }); renderToReact(ast, registry)
```

`TagDefinition`: `raw` (literal contents), `void` (no closer), `autoCloseSibling` (list-item style), `render(ctx)` with `node`, rendered `children`, plain `text`, `key`, `renderNodes`. Extra tags own their own sanitization.

## Run alone

```bash
pnpm --filter @osutourney/bbcode build
pnpm --filter @osutourney/bbcode test
pnpm --filter @osutourney/bbcode lint
```

License: `LicenseRef-Osutourney-Community-1.0`.
