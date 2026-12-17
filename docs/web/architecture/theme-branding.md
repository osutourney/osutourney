# Theme & branding

Staff edit the look of a tournament in the dashboard at `.../branding`; the public
portal, the tournament hub and the dashboard consume the same theme.

## Editor

`features/tournament-branding/`: assets (icon, cover, banner, favicon, background), then tabs
**Colors** (presets and grouped pickers), **Typography**, **Shape and density** and
**Background** (blur / brightness / contrast / saturate / opacity / tint overlay),
plus a sticky live preview. Draft logic (`branding-draft.ts`) is pure and unit-tested:
a `null` value clears a key, validation runs before saving. Recommended upload sizes
match `optimizeImageAsset` max edges: icon **512×512**, favicon **64×64**, cover
**1920×1080** (16:9), banner / page background **2560×1440** (16:9); larger files
are resized on upload (max 5 MB). Asset tiles for icon/favicon use `object-fit:
contain` (favicon tile stays near native size). The sticky branding preview shows
a browser-tab mock with the favicon at **16×16**. Public tournament/edition
metadata (`lib/site-seo.ts`) sets `metadata.icons` from `brand.favicon` (fallback:
icon) so the uploaded favicon appears in the browser tab.

- **Typography.** One combobox per role (body, headings): a curated family (grouped
  sans / display / serif / mono), a system stack, or any Google Fonts family typed
  by hand (`FontCombobox`). A **font file** can be uploaded per role
  (`POST/DELETE /dashboard/tournaments/:id/fonts/:role`, `body | heading`, woff2 / woff /
  ttf / otf, up to 2 MB, extension + magic-number checked, `CustomizePortal`
  capability, audited). An uploaded file wins over the family for that role and is
  stored as `settings.theme.fonts.bodyFontFile` / `headingFontFile`. The theme PATCH
  never carries those URLs: the server keeps them when `fonts` is replaced. Removing
  a file only unlinks it (the blob stays so frozen editions keep rendering). Weights,
  base size, heading scale, line height and letter spacing complete the tab. A legacy
  `customFontUrl` is still read and can be removed from the tab.
- **Shape and density.** Radius step, exact radius in px, per-group radius (buttons,
  cards, inputs), border width, shadow, card style (flat / outlined / elevated /
  glass), **atmosphere** (flat / soft / vivid — ambient page glow + glass mix),
  **chip style** (subtle / pill / bold), density, scale and content width. A one-click
  **Arena (dense)** look pack sets glass + compact + vivid + pill chips so a custom
  theme can mirror the denser platform default and then tweak each field. The preview
  renders a card, input, tabs, a short table, buttons and chips.
- **Platform default (no custom theme).** `@osutourney/tokens` ships a denser arena-like
  baseline (deeper dark, stronger blue atmosphere, glass surfaces, pill chips, slightly
  tighter density) for **dashboard / platform chrome**. Public tournament / edition shells
  (`portal-shell`, `tournament-hub`) start as a **solid canvas** (opaque surfaces, no glass
  inset) so organizers design the look; Shape → atmosphere / card style **glass** (or the
  Arena pack) opts back into translucency. Tournament / edition branding overrides only the
  keys it sets; empty fields keep this split default. Apps that consume the tokens kit
  inherit the token baseline; public shells flatten glass in CSS.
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
- **Background effects.** Optional filters on the uploaded page background
  (`settings.theme.backgroundEffects`: blur px, brightness / contrast / saturate
  multipliers, image opacity, overlay colour + opacity). Applied on a `::before`
  layer (`--site-background-*` CSS variables) so UI chrome stays sharp. Frozen with
  the edition branding snapshot.
- The edition portal editor (`features/portal-editor/portal-theme-panel.tsx`) reuses the
  same `FontCombobox`, `TypographyScaleFields` and `ShapeFields`; font files are only
  managed at tournament level.

## Storage and cascade

- Palette: `tournaments.settings.colors`. Fonts, sizes, images and backgroundEffects:
  `settings.theme` (`MediaService.applyThemeToTournament`; `fonts`, `sizes` and
  `backgroundEffects` are replaced as groups, `null` clears a key). Uploaded
  background URL: `settings.background`.
- Cascade tournament → edition → division. The live edition follows the tournament;
  when an edition completes it freezes a snapshot of **colors, images, fonts, sizes,
  background and backgroundEffects** (`edition.colors`, `settings.branding`,
  `settings.brandingTheme`, `brandingSnapshotAt`; see `buildEditionBrandingSnapshot`).
  `themeLevels()` in `lib/site-theme-fonts.ts` drops the tournament's live typography,
  sizes, background and effects for a frozen edition and layers the snapshot instead.
  Editions completed before snapshots existed keep following the tournament. An
  unpublished edition with empty `colors` and an empty `portal.theme` renders exactly
  the tournament look (covered by `lib/site-theme.test.ts`).
- Colors (`THEME_COLOR_KEYS` in `packages/contracts`): primary, secondary, accent,
  background, text, surface, muted, border, link, heading, sidebar, success,
  warning, danger. Sizes, fonts and background effects are validated by
  `siteThemeSizesSchema` / `siteThemeFontsSchema` / `siteThemeBackgroundEffectsSchema`
  (`sanitizeSiteTheme` drops a whole group that is invalid).

## Applying it on the web

- `lib/site-theme.ts` (`siteThemeStyle`, `dashboardThemeStyle`) maps the theme to CSS
  variables: colors (`--sidebar`, `--heading-color`, `--success`, `--warning`,
  `--destructive`), shape (`--site-radius`, `--radius-buttons|cards|inputs`,
  `--border-width`, `--card-border-color`, `--card-shadow`, `--card-surface`,
  `--content-max`, `--site-density-factor`, `--atmosphere-intensity`,
  `--site-glass-mix`, `--chip-radius` / `--chip-surface` / `--chip-border`),
  typography (`--font-weight-body|heading`, `--font-scale`, `--heading-scale`,
  `--line-height-base`, `--letter-spacing`) and background effects
  (`--site-background-blur|brightness|contrast|saturate|opacity|
  overlay|overlay-opacity|scale`, plus `--site-background-image`).
- **Token scope.** Tokens declared in `:root` with `var()` (the radius scale,
  `--surface-glass`, the `--text-*` / `--space-*` scales) are computed once at `:root`
  and inherited as *values*, so a descendant that changes `--card` or `--radius` would
  not affect them. `.theme-scope` and `.dash-shell` (in `globals.css`) re-declare all
  derived tokens on the element that receives the theme. Any new surface that applies a
  theme (previews included) must carry one of those classes. UI-kit CSS reads the
  optional tokens with fallbacks (`var(--radius-buttons, var(--radius-md))`) so nothing
  changes when a theme does not set them.
- `lib/site-theme-fonts.ts` resolves the font stacks and the list of font files;
  `hooks/use-theme-fonts.ts` injects the Google Fonts `<link data-theme-font>` (with the
  requested extra weights) and registers each file with the `FontFace` API under the
  families `Brand Body` / `Brand Heading` (`Brand Custom` for the legacy URL). A changed
  URL replaces the previous face. Google family names are validated against a strict
  pattern before they reach a URL.
- Shells call `useThemeFonts` (`portal-shell`, `tournament-hub-shell`, `dashboard-shell`).
