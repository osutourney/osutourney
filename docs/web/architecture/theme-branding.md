# Theme & branding

Customization is deliberately small: a tournament (and, through the cascade, its editions)
can change **14 colors, 5 images and one of four fonts**. Everything else (radius, density, shadows,
background effects, layout) belongs to the base theme in `@osutourney/tokens`. The dashboard
and every admin surface use the base theme only (no per-tournament theme scope).

## Editor

`features/tournament-branding/` (dashboard `.../branding`):

- **Assets:** icon, cover, banner, favicon, background. Recommended upload sizes are shown
  per asset; uploads go through `MediaService` (`POST/DELETE /dashboard/tournaments/:id/:asset`).
- **Colors:** presets (`theme-color-presets.ts`) plus grouped pickers for the 14
  `THEME_COLOR_KEYS` (brand, surfaces, text, status). Only filled keys are sent; the API
  replaces `settings.colors`, so an omitted key is cleared. Validation runs before saving.
- **Preview:** `BrandingPreview` renders the unsaved palette with the same token mapping
  the public site uses.

## Storage and cascade

- Palette: `tournaments.settings.colors`. Images: `settings.<asset>` / `settings.theme.images`
  (`MediaService.applyThemeToTournament` writes only `colors` and `images`; the schema in
  `packages/contracts/src/site-theme.ts` drops anything else).
- Edition: `edition.colors` (viewer-resolved: empty follows the tournament; `completed`
  freezes a snapshot of **colors, images and the background**, `settings.branding` and
  `settings.brandingTheme`, so later tournament changes no longer reach it). Legacy
  `portal.theme` is still read until the migration moves it to `settings.theme`.
- Public cascade: tournament → edition → division; a deeper level overrides only the keys it
  sets (`resolveSiteTheme`, `themeLevels` in `apps/web/src/lib/site-theme.ts`). A level with its own
  background or primary does not inherit the colors that matched the previous one (surfaces, borders,
  text; accent and link): what it leaves out is derived from its own colors, so an edition that only
  picks a green primary and background gets green cards and menus (`layerThemeColors`,
  `completeThemeColors` in contracts, shared with `apps/referee`).

## Rendering

`siteThemeStyle(sources)` maps the palette to CSS variables on the shell element
(`--primary`, `--background`, `--card`, `--border`, `--ring`, `--sidebar*`, `--link`,
`--heading-color`, `--success|warning|destructive`, …) and the images to
`--site-background-image`, `--site-cover`, `--site-banner`. Public shells
(`portal-shell`, `tournament-hub-shell`) apply it; `apps/referee` has its own colors-only
`edition-theme.ts`.

## Platform look

- **Seasonal skins.** Platform chrome can pick up a season (`spring` / `summer` /
  `autumn` / `winter`) via `html[data-season]` (`@osutourney/tokens/seasonal.css`).
  Seasons change the background wash, particles, and atmosphere glow only. Buttons,
  primary, accent, rings, and charts stay the platform blue.
  Default preference is **auto** (meteorological months; hemisphere north/south, with
  a first-visit guess from the saved timezone). Users can force a season or turn skins
  **off** in Settings → Preferences (`seasonSkin` / `seasonHemisphere` in
  `profile.preferences`). Tournament `.theme-scope` / `.dash-shell` colours still win
  inside branded surfaces.
- **Seasonal atmosphere.** When a season is active on a **platform main page**,
  `SeasonAtmosphere` (`@osutourney/ui`) mounts a fixed, non-interactive particle
  layer: sakura petals (spring), warm light motes (summer), falling leaves
  (autumn), snowflakes (winter), plus a soft wash. Styles live in `seasonal.css`
  (`.season-fx`). Respects `prefers-reduced-motion` (static particles). Web gates
  tint + particles via `seasonChromeAllowed` in `theme-provider.tsx` — **off** on
  `/dashboard`, `/tournaments` (public portal), and `/sheets`
  (`apps/web/src/lib/season-chrome.ts`). The Referee app keeps atmosphere on its
  own chrome.

## Typography

`theme.font` is a whitelist (`siteFontSchema`): `default` (the platform's), `rounded`, `clean` or
`mono`, all self-hosted. It applies to the tournament site and is frozen with the colors when an
edition completes. There is no custom CSS and no uploaded font.
