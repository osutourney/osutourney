# Plan: integración de bbxlang en OsuTourney

> bbxlang se llamó BBCodex durante la planificación (repo `A:\bbx`, npm `bbxlang`).

Plan de trabajo vivo. Fuente de verdad para retomar en una sesión nueva.
Última actualización: 2026-12-21 (tras publicar bbxlang 0.2.0).

## Objetivo

Las 24 vistas del site (23 de edición + `home` del torneo) pasan a ser
plantillas `.bbx` editables desde el dashboard, renderizadas en el servidor con
[bbxlang](https://lehenna.github.io/bbxlang/es/) (repo `A:\bbx`, paquete npm
`bbxlang`). Miliastry (editor aliado) consume solo **datos y contratos**
(nunca HTML) con client tokens `otc_` de solo lectura y renderiza con su propio
motor.

Decisiones ya tomadas (no reabrir):

- Sin versión React: cada vista nace como plantilla `.bbx` por defecto con todo
  lo que hace hoy el estático, incluida la interacción. Un solo camino de render.
- Render en servidor (RSC); el navegador recibe HTML + `bbxlang/runtime` (<2 KB).
  El editor renderiza en cliente (preview en vivo).
- Catálogo rico **en bbxlang**, cero componentes propios de OsuTourney. Si a una
  plantilla le falta algo, se agrega a bbxlang como componente genérico.
- Client tokens globales a datos públicos, restringibles a una lista de
  torneos, creados solo desde `/ops` por owner u operations; límite 180/min.
- Rate limit en Redis (ventana fija con Lua), compartido entre réplicas.
- Paginación por URL + SSR; el contexto trae los `href` ya construidos.

## Estado (2026-12-21)

`bbxlang@0.2.0` está publicado (npm y crate), pero **sin** A-deps (`deps()`) ni
A-catálogo: solo trae el lenguaje, el árbol, el tema, las clases del host y los
componentes de usuario. Sin el catálogo, las 24 vistas por defecto en `.bbx` no
pueden tener paridad con las de React, así que se decidió una **integración
incremental** (decisión del usuario):

Hecho en OsuTourney (paso 0, adelanta partes de D y F):

- `apps/web` depende de `bbxlang@^0.2.0` (`serverExternalPackages`).
- `features/site-pages/bbx-view.tsx` (RSC, `bbxlang/render`) +
  `bbx-runtime.tsx` (isla con `hydrate`, sin acciones) +
  `bbx-theme.css` (`--bbx-*` → tokens). Lo usan `SiteView` y `/pages/:slug`.
- Editor: vista previa con `bbxlang` completo cargado bajo demanda y
  diagnósticos de `lint` (`actions: []`).
- Retirado `@osutourney/bbcode`; sin migración: bbxlang es superconjunto del
  BBCode clásico y `site_pages.bbcode` sigue guardando la fuente (la columna
  `format` ya no hace falta).
- **Se mantiene temporalmente** el fallback a las vistas React: la decisión
  "sin fallback" queda pospuesta hasta que exista el catálogo (bbxlang 0.3.0).

Hecho también (fases B y C, 2026-12-21):

- **B**: tabla `client_tokens` (migración `0021_client_tokens.sql`), use cases y
  guard en `@osutourney/identity` (`client-token-auth.ts`, `client-tokens.ts`),
  allow-list `/site` + `/bbx`, scope por torneo en `ApiKeyScopeGuard`,
  `allowed_origins`, `/ops/client-tokens` (API + página). Rate limit en Redis
  (`apps/api/src/rate-limit.ts`) compartido entre réplicas, fail-open.
- **C**: contrato `packages/contracts/src/bbx-context.ts` (zod/v4 → JSON Schema),
  builder `apps/api/src/modules/edition/build-bbx-context.ts` sobre
  `buildSiteBundle` (el plan lo ubicaba en `features/edition`, pero
  `buildSiteBundle` vive en el API y compone varios features), endpoints
  `/bbx/manifest`, `/bbx/editions/:id/context|schema|theme`,
  `/bbx/tournaments/:id/context`. Caché Redis bajo el contador
  `ot:edition-gen:{id}` que `@osutourney/realtime` incrementa en cada fan-out
  realtime de la edición; ETag/304 de Express. Doc para Miliastry:
  [bbx-context.md](../architecture/bbx-context.md).
- Movido a `contracts` (`edition-modules.ts`): módulos de edición y secciones
  del site, compartidos por el web y el contexto.

Limitaciones de C (v1) a resolver antes de E:

- ~~Vistas `pending` en el manifest~~ (resuelto con 0.3.0).
- Sin bloque `t` en el contexto: el API no traduce, da `labelKey`. El render del web
  (D) añadirá `t` con el catálogo; para Miliastry, `GET /bbx/messages?lng=`.
- ~~`data_roots`~~: descartado (ver desviaciones abajo).

Hecho con `bbxlang@0.3.0` (D, E y F de una vez, decisión del usuario, 2026-12-21):

- **Contexto completo**: fuentes `standings`, `brackets` (+ `bracket`, `groups`),
  `stats`, `registration`, `highlights`; `match.games`/`rundown`, `teamMatches`,
  `staffGroups`, búsqueda `?q=`, `pageHref`, `me` ampliado (equipo, screening) y
  `?preview=1` para staff. Ya no hay vistas `pending`.
- **E**: `packages/site-templates` con las 23 vistas de edición + `home` de torneo
  (la librería `ot-*` se retiró después: hoy las hojas usan solo etiquetas oficiales mapeadas a `@osutourney/ui`); generador `generate.mjs` (`--check` en `build`) y tests
  (`check`, raíces, rutas contra el JSON Schema, acciones, claves `t.*`).
- **D**: `BbxEditionPage` (RSC; vistas personales y previews en el navegador),
  `t` desde el catálogo del site, `labelKey` → `label`, enlaces relativos,
  acciones (`BBX_SITE_ACTIONS` en contracts + `bbx-actions.ts`) y refresco por
  realtime. **Sin fallback**: se borraron los componentes React del portal.
- **F**: editor con todas las vistas (default / borrador / publicada), publicar,
  guardar borrador, restaurar por defecto, preview con el contexto real a
  375/768/1280, diagnósticos con acciones + librería + datos y panel de referencia.

Paridad visual (2026-12-22): las plantillas por defecto usaban el catálogo genérico de
bbxlang y no se parecían a las vistas React. Se reescribieron las 24 con las mismas clases
BEM (se restauraron sus hojas de estilo) y el contexto ganó los datos que faltaban; se
compararon lado a lado con la versión anterior. Diferencias conocidas: la vista previa del
mapa es un reproductor de audio (no un botón), los filtros y la ronda de estadísticas se
aplican con un botón, y las opciones de registro no llevan icono ni descripción.

Plantillas en la base (2026-12-22, decisión del usuario): las plantillas por defecto son filas
compartidas de `site_templates`; cada edición guarda una hoja propia solo si personaliza la vista.
Los `.bbx` quedan como contenido inicial; se retiró el generador (`generated.ts`).

`bbxlang@0.7.0` (2026-12-25): el site pasa de inyectar HTML a `renderView` + `BbxView`. El reproductor, los
campos y la barra de filtros son componentes React dentro de la hoja; se borraron los portales, las
expresiones regulares sobre el HTML y `useSoftNavigation`. Ver
[site-pages-bbcode.md](../architecture/site-pages-bbcode.md).

Desviaciones del plan:

- **Sin `data_roots`** ni migración `source`/`format`: el servidor siempre pide el
  contexto completo de la vista (cacheado), y `deps()` se usa en editor y tests.
- Acciones finales: `auth.login`, `auth.linkDiscord`, `registration.*`, `team.*`,
  `screening.*`. Búsqueda, filtros y selectores son enlaces o formularios GET
  (funcionan sin JS), por eso no hay `nav.go`/`list.search`. La disponibilidad y
  la programación del equipo siguen en React (`my-team/availability|scheduling`).
- El editor usa el `Textarea` del kit (sin resaltado ni autocompletado en línea);
  la referencia de componentes, acciones y datos va en un panel aparte.
- Preview en un contenedor con ancho fijo, no en `iframe`.

Los textos de `t` para editores externos (Miliastry) salen de
`GET /bbx/messages?lng=es|en` (`sheetMessages` de `@osutourney/i18n`, el mismo que usa la web).

## Estado de bbxlang antes de 0.2.0 (histórico)

Hecho en esta ronda:

| Pieza | Estado |
| --- | --- |
| Árbol de vista (`renderTree`, `TREE_VERSION = 1`), resolución de props compartida, HTML y texto construidos desde el árbol | Hecho |
| Plan compilado (HTML estático precalculado + huecos): 35 µs vs 32 µs de 0.1.0 | Hecho |
| Tema con alcance: `theme/tokens.json` → `bbxlang.css`, `:where()`, `data-bbx-scheme`, opción `classes`, `slots` en el catálogo | Hecho |
| Componentes de usuario: `[component]`, `[prop]`, `[slot]`, bibliotecas (`components`), `Template.components()`, BBX301–304 | Hecho |
| Docs web (en/es): Tema y clases, Componentes propios; `docs/theme.md`, `docs/user-components.md`, `docs/tree.md` | Hecho |

Falta (ahora para 0.3.0) (bloquea partes de la integración, ver columna):

| Pieza | Bloquea |
| --- | --- |
| **A-deps** `deps(source)`: `values` (rutas normalizadas, `teams[].name`), `roots`, `actions` (nombre, tipo, campos de form). También en `Template`, `check`/`lint`, wasm y npm. Sigue props de componentes de usuario. Variables `{{first}}`/`{{last}}` en `[each]`. | C3 (`data_roots`), F (editor pide solo raíces nuevas) |
| **A-catálogo** componentes genéricos (lista en el anexo), primero los que desbloquean vistas: `pagination`, `avatar`/`user`/`flag`, `media-card`, `matchup`, `scoreboard`, `bracket`, `standings`, `datagrid`, `time`, `chart`, `modal`, `steps`, `copy`. Cada uno con slots verificados por `tests/slots.rs` y entrada en el diferencial `tests/plan.rs`. | E (plantillas por defecto) |
| **A-docs** una página por grupo y por componente grande, con galería de variantes, tabla de props generada del catálogo, slots/variables y "abrir en playground"; check de CI sin drift. | Publicación 0.2.0 |
| **A-spec** `docs/spec.md` normativo + suite de conformidad `tests/conformance/` publicada en npm (fuente + datos → árbol/HTML esperado). | Miliastry |
| Publicar `bbxlang@0.3.0` (npm) y crate. | D, E, F |

Pendiente conocido, fuera de 0.3.0: slots con nombre (`[slot name=…]`),
props de tipo `action`, `targets` por plataforma, `ir.schema.json`, renderers
nativos (ver roadmap de `A:\bbx`).

## Fases en OsuTourney

Orden y dependencias:

```
A-deps ──────────────┐
A-catálogo ──────────┼─► publicar bbxlang 0.2.0 ─► D + E (un solo cambio) ─► F
A-docs / A-spec ─────┘
B (tokens + Redis) ─► C (contexto /bbx) ───────────► D + E
```

B y C **no dependen** de bbxlang: pueden empezar ya, en paralelo con A-deps y
el catálogo.

### B. Client tokens + rate limit en Redis

1. Schema `packages/database/src/schema/identity.ts`: `client_tokens` (`id`,
   `name`, `token_hash`, `prefix_hint`, `tournament_ids jsonb null`,
   `allowed_origins jsonb null`, `created_by` FK users, `last_used_at`,
   `expires_at`, `revoked`, timestamps). `pnpm db:generate` →
   `0021_client_tokens.sql`.
2. `packages/features/identity`: `client-token-auth.ts` (prefijo `otc_`, hash,
   `resolveClientTokenAuth` → `{ kind: 'client', tokenId, tournamentIds }`),
   `create-client-token.ts`, `revoke-client-token.ts` (AuditLog
   `identity.client-token.*`), puerto en `domain/`, repo Drizzle en
   `infrastructure/`.
3. `packages/contracts/src/client-tokens.ts`: DTOs Zod.
4. API: `GET/POST/DELETE /ops/client-tokens` en `platform.controller.ts` con
   `@PlatformAdminOnly('owner','operations')`; el secreto se muestra una vez.
   Guard con **allow-list** `/site/*` y `/bbx/*` (GET y POST de búsqueda), scope
   por torneo reutilizando `ApiKeyScopeGuard`/`EditionResolverService`, nunca
   drafts. CORS por `allowed_origins` si está definido.
5. Rate limit: sacar el limitador de `apps/api/src/main.ts`
   (`rateLimitIdentity`) a `apps/api/src/rate-limit.ts`. Redis con
   `createRedisConnection` (`@osutourney/queue`), script Lua `INCR` +
   `PEXPIRE`, clave `ot:rl:<tier>:<hash>:<ventana>`, cabeceras `RateLimit-*` y
   `Retry-After`. Fail-open con log `security.rate_limit.redis_down`. Tiers:
   auth 30, anon 60, apikey 60, client 180, jwt 300. `resolveRateTier` puro y
   testeado con Redis mockeado.
6. Web `/[lng]/ops/client-tokens` (página + `features/ops/client-tokens-client.tsx`):
   listar, crear (nombre, torneos, expiración), revocar, copiar el secreto una
   vez. Kit UI, i18n es/en, entrada en el nav de ops.
7. Docs: `docs/ai/08-security-audit.md`, `docs/ai/05-operations.md`.

### C. Contexto de datos `/bbx`

1. `packages/contracts/src/bbx-context.ts`: manifest por `viewKey` (fuentes y
   params), Zod por fuente con **valores ya formateados** (`startsAtLabel`,
   `href`, `avatarUrl`, `flagUrl`, `isLive`, `scoreLabel`, `modsLabel`…),
   bloques comunes (`tournament`, `edition`, `divisions`, `nav`, `lng`, `t`,
   `pagination`), `contextVersion: 1`.
2. `packages/features/edition/src/application/build-bbx-context.ts` sobre
   `buildSiteBundle` y los use cases existentes; paginación con `respondList`.
3. `apps/api/src/modules/edition/bbx.controller.ts`:
   - `GET /bbx/manifest`: vistas, params, raíz → fuente, catálogo de acciones
     (valor esperado, si requiere sesión), versión de bbxlang soportada.
   - `GET /bbx/editions/:id/context?view&page&lng&roots=` y
     `GET /bbx/tournaments/:id/context?view=home`: cache Redis por (edición,
     fuente, página) invalidada por los DomainEvents existentes, `ETag`.
   - `GET /bbx/editions/:id/schema?view`: JSON Schema (desde Zod) + ejemplo.
   - `GET /bbx/editions/:id/theme`: tokens de branding + URL del CSS público.
   - Bloque `me` solo con sesión de usuario (nunca con client token), sin cache
     compartida.
   - Al guardar una página: `check()` + `deps()` y guardar `data_roots` en
     `site_pages` (requiere A-deps; hasta entonces, pedir las fuentes del
     manifest de la vista).
4. Docs para Miliastry en `docs/` (contratos, versionado, ejemplos `curl`).

### D + E. Render SSR y plantillas por defecto (un solo cambio, sin fallback)

1. Hecho con 0.2.0 (ver Estado); al salir 0.3.0, subir la dependencia.
2. `features/site-pages/bbx-view.tsx` (RSC): `compile` cacheado por
   `page.id + updatedAt` con `classes` (mapa a BEM de `@osutourney/ui`) →
   `render(context)`; `bbx-runtime.tsx` (isla cliente) con `hydrate`.
3. `features/site-pages/bbx-actions.ts`: registro literal (`nav.go`,
   `list.search`, `list.filter`, `edition.register`, `team.create`,
   `team.join`, `team.leave`, `screening.appeal`, `availability.save`…),
   validado server-side por los endpoints existentes; exportado para
   `compile({ actions })`.
4. Tema: `features/site-pages/bbx-theme.css` mapea `--bbx-*` →
   `@osutourney/tokens`; branding de edición/torneo como variables en el
   contenedor; `data-bbx-scheme` sigue el tema del site.
5. `packages/site-templates` (`src/edition/<view>.bbx`, `src/tournament/home.bbx`,
   índice tipado por `viewKey`, licencia del repo): las 24 vistas con paridad
   funcional. Por vista: snapshot con contexto fixture y test `deps() ⊆ manifest`.
6. `SiteView`: página publicada → plantilla por defecto → render bbxlang.
   Borrar los componentes React del portal y retirar `@osutourney/bbcode`.
   Migración `site_pages.bbcode` → `source` + `format` (`bbcode` | `bbx`).
7. Docs: `docs/ai/04-web-ui-i18n.md`, `docs/architecture/inventory.md`.

### F. Editor estilo playground (reemplaza `site-pages-editor.tsx`)

Navegador de vistas, código con resaltado y diagnósticos en vivo (`lint` con
`actions` + `data`), autocompletado de componentes (`components()` +
`Template.components()`) y rutas (`/schema`), panel JSON del contexto con
selector de entidad, preview en iframe con presets 375/768/1280, acciones como
stubs, borrador/publicar/restaurar por defecto, contador de 64 KB.

## Lo que hace el usuario (commits y publicación)

1. **Ahora, en `A:\bbx`**: commitear el trabajo hecho (ver mensajes sugeridos
   abajo). No publicar todavía: 0.2.0 sale cuando estén A-deps y el catálogo.
2. **Al terminar A-deps + catálogo + docs**: subir versión a `0.2.0` en
   `Cargo.toml` y `npm/package.json`, mover `Unreleased` del CHANGELOG, publicar
   npm (`npm publish` en `npm/`) y crate (`cargo publish`).
3. En OsuTourney, cada fase en su rama/PR con `type(scope): subject`.

Commits sugeridos en `A:\bbx` (en este orden):

```
feat(tree): add the view tree and build html and text from it
perf(render): precompile static html in compiled templates
feat(theme): scoped theme tokens, classes option and catalog slots
feat(components): user components with props, slot and libraries
docs: theme, user components and tree pages
```

## Siguiente paso recomendado

Dos frentes en paralelo:

- `A:\bbx`: **A-deps** (pequeño, desbloquea C3 y F), luego el catálogo por
  orden de vistas.
- OsuTourney: **Fase B** (client tokens + Redis), que no depende de bbxlang.

## Anexo: catálogo previsto (A-catálogo)

| Grupo | Componentes |
| --- | --- |
| Layout | `section`, `hero`, `banner`, `split`, `stack`, `container`, `sticky`, `spacer`, `aspect` |
| Navegación | `nav`/`nav-item`, `breadcrumb`, `menu`/`dropdown`, `toc`, `anchor`, `pagination`, `segmented` |
| Identidad | `avatar`, `avatar-group`, `user`, `flag`, `icon`, `logo` |
| Contenido | `media-card`, `list-item`/`media`, `dl`/`kv`, `chip`, `chip-group`, `tag`, `empty-state`, `callout` |
| Datos | `table` (sortable, filter, columns desde `data`), `datagrid`, `leaderboard`, `standings` |
| Competición | `bracket`, `matchup`, `scoreboard`, `group-grid`, `roster`, `schedule` |
| Métricas | `stat`, `stat-group`, `progress`, `meter`, `ring`, `chart` (SVG sin JS), `sparkline`, `heatmap` |
| Tiempo | `time`, `countdown`, `timeline`/`event`, `calendar` |
| Overlays | `modal`, `drawer`, `tooltip`, `popover`, `accordion`, `toggle`/`switch`, `steps`/`step` |
| Formularios | `field` ampliado (multi-select, combobox, slider), `fieldset`, estados de `form` |
| Medios | `gallery`/`carousel`, `embed` (allow-list de proveedores), `video` con poster |
| Utilidades | `copy`, `qr`, `status`, `skeleton`, `divider` con texto, `badge` con count |

Cobertura: brackets → `bracket`; matches → `matchup` + `scoreboard` + `time`;
mappools → `media-card` + `chip` + `dl` + `copy`; teams → `media-card` +
`roster` + `user`; standings/groups → `standings`/`group-grid`; stats →
`chart` + `leaderboard` + `datagrid`; schedule → `schedule`/`calendar`;
register/my_team/screening → `steps` + `form` + `modal`.

## Verificación por fase

- bbxlang: `cargo test --all-features`, `cargo test --no-default-features`,
  clippy en los 4 targets de CI, `npm test`, build de `web/`,
  `node scripts/gen-theme.mjs --check`.
- B: tests Vitest de auth/scope/allow-list/tier; `curl` con `otc_` a `/bbx`
  (200), a `/dashboard` (403), ráfaga >180/min (429 + `Retry-After`); dos
  procesos del API comparten contador; Redis caído → pasa y loguea.
- C: snapshots de contexto por vista, ETag/304, invalidación por evento.
- D+E: snapshot de render por vista, vista sin JS (paginación por enlaces) y
  con acciones, modo oscuro y branding.
- Siempre: `pnpm i18n:check`, `pnpm grep:no-tailwind`,
  `pnpm exec turbo run build lint test typecheck`.
