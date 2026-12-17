import {
  THEME_COLOR_KEYS,
  pickThemeColors,
  siteThemeBackgroundEffectsSchema,
  siteThemeFontsSchema,
  siteThemeSizesSchema,
  themeColorsSchema,
  type ThemeColorKey,
} from "@osutourney/contracts"

type Bag = Record<string, unknown>

export type CustomFontRole = "both" | "body" | "heading"
export type FontRole = "body" | "heading"

export const SIZE_TEXT_KEYS = [
  "radius",
  "radiusButtons",
  "radiusCards",
  "radiusInputs",
  "density",
  "borderWidth",
  "shadow",
  "cardStyle",
  "atmosphere",
  "chipStyle",
  "contentWidth",
] as const
export const SIZE_NUMBER_KEYS = ["scale", "radiusPx"] as const
export const FONT_NUMBER_KEYS = [
  "bodyWeight", "headingWeight", "baseSize", "headingScale", "lineHeight", "letterSpacing",
] as const
export const BACKGROUND_EFFECT_NUMBER_KEYS = [
  "blur", "brightness", "contrast", "saturate", "opacity", "overlayOpacity",
] as const

export type SizeTextKey = (typeof SIZE_TEXT_KEYS)[number]
export type SizeNumberKey = (typeof SIZE_NUMBER_KEYS)[number]
export type FontNumberKey = (typeof FONT_NUMBER_KEYS)[number]
export type BackgroundEffectNumberKey = (typeof BACKGROUND_EFFECT_NUMBER_KEYS)[number]

/** Form state: empty string means "use the platform default" for every field. */
export type BrandingDraft = {
  colors: Record<ThemeColorKey, string>
  fonts: {
    /** One value per role: a curated family, a system stack name, or any typed Google family. */
    body: string
    heading: string
    /** Legacy single font link; only editable to remove it. */
    customFontUrl: string
    customFontRole: CustomFontRole
  } & Record<FontNumberKey, string>
  sizes: Record<SizeTextKey | SizeNumberKey, string>
  backgroundEffects: Record<BackgroundEffectNumberKey, string> & { overlay: string }
}

export const COLOR_GROUPS: Array<{ id: "brand" | "surfaces" | "text" | "status"; keys: ThemeColorKey[] }> = [
  { id: "brand", keys: ["primary", "secondary", "accent", "link"] },
  { id: "surfaces", keys: ["background", "surface", "sidebar", "border"] },
  { id: "text", keys: ["text", "heading", "muted"] },
  { id: "status", keys: ["success", "warning", "danger"] },
]

export type FontGroup = "system" | "sans" | "display" | "serif" | "mono"

export type FontOption = {
  name: string
  group: FontGroup
  /** System stacks are not loaded from Google; they map to `bodyFont` / `headingFont`. */
  css?: string
}

/** Curated families offered in the combobox; any other Google family can be typed. */
export const FONT_OPTIONS: FontOption[] = [
  { name: "System UI", group: "system", css: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif" },
  { name: "System serif", group: "system", css: "ui-serif, Georgia, Cambria, 'Times New Roman', serif" },
  { name: "System monospace", group: "system", css: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
  ...[
    "Inter", "Roboto", "Open Sans", "Lato", "Poppins", "Montserrat", "Nunito Sans", "Nunito", "Outfit",
    "Work Sans", "DM Sans", "Source Sans 3", "Noto Sans", "Rubik", "Manrope", "Plus Jakarta Sans",
    "Figtree", "Barlow", "Mulish", "Karla", "IBM Plex Sans", "Public Sans",
  ].map((name): FontOption => ({ name, group: "sans" })),
  ...[
    "Space Grotesk", "Rajdhani", "Orbitron", "Oswald", "Bebas Neue", "Anton", "Exo 2", "Russo One",
    "Chakra Petch", "Teko", "Audiowide", "Bangers",
  ].map((name): FontOption => ({ name, group: "display" })),
  ...[
    "Merriweather", "Playfair Display", "Lora", "Source Serif 4", "Crimson Pro", "Libre Baskerville",
  ].map((name): FontOption => ({ name, group: "serif" })),
  ...["JetBrains Mono", "Fira Code", "Source Code Pro", "IBM Plex Mono"].map((name): FontOption => ({ name, group: "mono" })),
]

export const FONT_GROUP_ORDER: FontGroup[] = ["system", "sans", "display", "serif", "mono"]

/** Kept for callers that only need the family names. */
export const FONT_CHOICES = FONT_OPTIONS.filter((option) => !option.css).map((option) => option.name)

function systemOptionByCss(css: string): FontOption | undefined {
  return FONT_OPTIONS.find((option) => option.css === css)
}

function systemOptionByName(name: string): FontOption | undefined {
  const key = name.trim().toLowerCase()
  return FONT_OPTIONS.find((option) => option.css && option.name.toLowerCase() === key)
}

function asBag(value: unknown): Bag {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Bag : {}
}

function text(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function numberText(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : ""
}

export function emptyColors(): Record<ThemeColorKey, string> {
  return Object.fromEntries(THEME_COLOR_KEYS.map((key) => [key, ""])) as Record<ThemeColorKey, string>
}

export function emptyFonts(): BrandingDraft["fonts"] {
  return {
    body: "",
    heading: "",
    customFontUrl: "",
    customFontRole: "both",
    bodyWeight: "",
    headingWeight: "",
    baseSize: "",
    headingScale: "",
    lineHeight: "",
    letterSpacing: "",
  }
}

export function emptySizes(): BrandingDraft["sizes"] {
  return Object.fromEntries([...SIZE_TEXT_KEYS, ...SIZE_NUMBER_KEYS].map((key) => [key, ""])) as BrandingDraft["sizes"]
}

export function emptyBackgroundEffects(): BrandingDraft["backgroundEffects"] {
  return {
    blur: "",
    brightness: "",
    contrast: "",
    saturate: "",
    opacity: "",
    overlay: "",
    overlayOpacity: "",
  }
}

function fontLabel(google: unknown, stack: unknown): string {
  const family = text(google)
  if (family) return family
  const css = text(stack)
  return css ? systemOptionByCss(css)?.name ?? "" : ""
}

export function draftFromTournament(tournament: Bag | undefined): BrandingDraft {
  const settings = asBag(tournament?.settings)
  const theme = asBag(settings.theme)
  const fonts = asBag(theme.fonts)
  const sizes = asBag(theme.sizes)
  const palette = pickThemeColors(settings.colors)
  const role = fonts.customFontRole === "body" || fonts.customFontRole === "heading" ? fonts.customFontRole : "both"

  const draftFonts = emptyFonts()
  draftFonts.body = fontLabel(fonts.googleBodyFont, fonts.bodyFont)
  draftFonts.heading = fontLabel(fonts.googleHeadingFont, fonts.headingFont)
  draftFonts.customFontUrl = text(fonts.customFontUrl)
  draftFonts.customFontRole = role
  for (const key of FONT_NUMBER_KEYS) draftFonts[key] = numberText(fonts[key])

  const draftSizes = emptySizes()
  for (const key of SIZE_TEXT_KEYS) draftSizes[key] = text(sizes[key])
  for (const key of SIZE_NUMBER_KEYS) draftSizes[key] = numberText(sizes[key])

  const effects = asBag(theme.backgroundEffects)
  const draftEffects = emptyBackgroundEffects()
  for (const key of BACKGROUND_EFFECT_NUMBER_KEYS) draftEffects[key] = numberText(effects[key])
  draftEffects.overlay = text(effects.overlay)

  return {
    colors: { ...emptyColors(), ...palette } as Record<ThemeColorKey, string>,
    fonts: draftFonts,
    sizes: draftSizes,
    backgroundEffects: draftEffects,
  }
}

function nullIfEmpty(value: string): string | null {
  const trimmed = value.trim()
  return trimmed || null
}

function numberOrNull(value: string): number | null {
  const trimmed = value.trim()
  return trimmed === "" ? null : Number(trimmed)
}

/** The Google family / stack pair written for one role (the other half is cleared). */
export function fontPatch(role: FontRole, value: string, existing: Bag): Bag {
  const googleKey = role === "body" ? "googleBodyFont" : "googleHeadingFont"
  const stackKey = role === "body" ? "bodyFont" : "headingFont"
  const name = value.trim()
  if (!name) {
    // A stack set elsewhere (e.g. imported) survives when the combobox is empty.
    const stack = text(existing[stackKey])
    return { [googleKey]: null, [stackKey]: stack && !systemOptionByCss(stack) ? stack : null }
  }
  const system = systemOptionByName(name)
  return system
    ? { [googleKey]: null, [stackKey]: system.css }
    : { [googleKey]: name, [stackKey]: null }
}

export type BrandingPatch = {
  colors: Record<string, string>
  fonts: Record<string, unknown>
  sizes: Record<string, unknown>
  backgroundEffects: Record<string, unknown>
}

/**
 * `null` clears a key in the tournament theme. Uploaded font files are not part of the
 * patch: the API keeps them, and they are changed through the font upload endpoints.
 */
export function patchFromDraft(draft: BrandingDraft, tournament: Bag | undefined): BrandingPatch {
  const existingFonts = asBag(asBag(asBag(tournament?.settings).theme).fonts)
  const customFontUrl = nullIfEmpty(draft.fonts.customFontUrl)
  const fonts: Bag = {
    ...fontPatch("body", draft.fonts.body, existingFonts),
    ...fontPatch("heading", draft.fonts.heading, existingFonts),
    customFontUrl,
    customFontRole: customFontUrl ? draft.fonts.customFontRole : null,
  }
  for (const key of FONT_NUMBER_KEYS) fonts[key] = numberOrNull(draft.fonts[key])

  const sizes: Bag = {}
  for (const key of SIZE_TEXT_KEYS) sizes[key] = nullIfEmpty(draft.sizes[key])
  for (const key of SIZE_NUMBER_KEYS) sizes[key] = numberOrNull(draft.sizes[key])

  const backgroundEffects: Bag = {
    overlay: nullIfEmpty(draft.backgroundEffects.overlay),
  }
  for (const key of BACKGROUND_EFFECT_NUMBER_KEYS) {
    backgroundEffects[key] = numberOrNull(draft.backgroundEffects[key])
  }

  return {
    colors: Object.fromEntries(
      THEME_COLOR_KEYS.map((key) => [key, draft.colors[key].trim()] as const).filter(([, value]) => value),
    ),
    fonts,
    sizes,
    backgroundEffects,
  }
}

export type BrandingErrors = { colors: ThemeColorKey[]; fonts: boolean; sizes: boolean; backgroundEffects: boolean }

export function validateDraft(draft: BrandingDraft, tournament: Bag | undefined): BrandingErrors {
  const patch = patchFromDraft(draft, tournament)
  const colors = THEME_COLOR_KEYS.filter(
    (key) => draft.colors[key].trim() !== "" && !themeColorsSchema.shape[key].safeParse(draft.colors[key].trim()).success,
  )
  return {
    colors,
    fonts: !siteThemeFontsSchema.safeParse(patch.fonts).success,
    sizes: !siteThemeSizesSchema.safeParse(patch.sizes).success,
    backgroundEffects: !siteThemeBackgroundEffectsSchema.safeParse(patch.backgroundEffects).success,
  }
}

export function hasErrors(errors: BrandingErrors): boolean {
  return errors.colors.length > 0 || errors.fonts || errors.sizes || errors.backgroundEffects
}

/** The font file URL uploaded for a role, if any. */
export function fontFileOf(tournament: Bag | undefined, role: FontRole): string {
  const fonts = asBag(asBag(asBag(tournament?.settings).theme).fonts)
  return text(role === "body" ? fonts.bodyFontFile : fonts.headingFontFile)
}
