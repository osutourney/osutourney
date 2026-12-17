import { isEditionBrandFrozen, readEditionBrandingTheme } from "@osutourney/contracts"

type Bag = Record<string, unknown>

/** Family name registered for the uploaded/linked custom font file. */
export const CUSTOM_FONT_FAMILY = "Brand Custom"

const FALLBACK_STACK = "ui-sans-serif, system-ui, sans-serif"
const GOOGLE_FONT_NAME = /^[A-Za-z0-9][A-Za-z0-9 .-]{0,78}$/

/** Families registered for the uploaded font file of each role. */
export const BODY_FONT_FAMILY = "Brand Body"
export const HEADING_FONT_FAMILY = "Brand Heading"

type FontFile = { family: string; url: string }
type FontChoice = { css: string; google?: string; file?: FontFile }

export type ResolvedThemeFonts = {
  body?: string
  heading?: string
  googleFamilies: string[]
  /** Font files that must be registered with `FontFace` (deduplicated by family + url). */
  fontFiles: FontFile[]
  /** Extra weights (bodyWeight / headingWeight) to request from Google Fonts. */
  weights: number[]
}

function asObject(value: unknown): Bag {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Bag : {}
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

function googleName(value: unknown): string | undefined {
  const name = text(value)
  return name && GOOGLE_FONT_NAME.test(name) ? name : undefined
}

function httpUrl(value: unknown): string | undefined {
  return typeof value === "string" && /^https?:\/\//i.test(value) ? value : undefined
}

function googleChoice(name: string): FontChoice {
  return { css: `"${name}", ${FALLBACK_STACK}`, google: name }
}

function weightOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 900 ? value : undefined
}

function fileChoice(family: string, url: string): FontChoice {
  return { css: `"${family}", ${FALLBACK_STACK}`, file: { family, url } }
}

function levelFonts(theme: Bag, fonts: Bag): { body?: FontChoice; heading?: FontChoice } {
  const bodyGoogle = googleName(fonts.googleBodyFont)
  const headingGoogle = googleName(fonts.googleHeadingFont)
  const bodyStack = text(fonts.bodyFont ?? theme.fontFamily)
  const headingStack = text(fonts.headingFont)

  let body: FontChoice | undefined = bodyGoogle ? googleChoice(bodyGoogle) : bodyStack ? { css: bodyStack } : undefined
  let heading: FontChoice | undefined = headingGoogle
    ? googleChoice(headingGoogle)
    : headingStack ? { css: headingStack } : undefined

  // Legacy single custom font URL (one file for body, heading or both).
  const customUrl = httpUrl(fonts.customFontUrl)
  if (customUrl) {
    const role = fonts.customFontRole === "body" || fonts.customFontRole === "heading" ? fonts.customFontRole : "both"
    const custom = fileChoice(CUSTOM_FONT_FAMILY, customUrl)
    if (role !== "heading") body = custom
    if (role !== "body") heading = custom
  }

  // Per-role uploaded files win over the Google / system choice for that role.
  const bodyFile = httpUrl(fonts.bodyFontFile)
  const headingFile = httpUrl(fonts.headingFontFile)
  if (bodyFile) body = fileChoice(BODY_FONT_FAMILY, bodyFile)
  if (headingFile) heading = fileChoice(HEADING_FONT_FAMILY, headingFile)
  return { body, heading }
}

/**
 * Tournament → edition → division cascade for typography. A deeper level only
 * overrides the roles it actually sets.
 */
export function resolveThemeFonts(levels: unknown[]): ResolvedThemeFonts {
  let body: FontChoice | undefined
  let heading: FontChoice | undefined
  let bodyWeight: number | undefined
  let headingWeight: number | undefined

  for (const level of levels) {
    const source = asObject(level)
    const theme = asObject(source.theme ?? asObject(source.portal).theme ?? asObject(source.settings).theme)
    const resolved = levelFonts(theme, asObject(theme.fonts))
    if (resolved.body) body = resolved.body
    if (resolved.heading) heading = resolved.heading
    const fonts = asObject(theme.fonts)
    bodyWeight = weightOf(fonts.bodyWeight) ?? bodyWeight
    headingWeight = weightOf(fonts.headingWeight) ?? headingWeight
  }

  const googleFamilies = [...new Set([body?.google, heading?.google].filter((name): name is string => Boolean(name)))]
  const fontFiles: FontFile[] = []
  for (const file of [body?.file, heading?.file]) {
    if (file && !fontFiles.some((entry) => entry.family === file.family && entry.url === file.url)) fontFiles.push(file)
  }
  const weights = [...new Set([bodyWeight, headingWeight].filter((w): w is number => w !== undefined))]
  return { body: body?.css, heading: heading?.css, googleFamilies, fontFiles, weights }
}

export type ThemeCascade = { tournament?: unknown; edition?: unknown; divisions?: unknown[] | unknown }

/** The tournament without its live typography, sizes and background (a frozen edition ignores them). */
function omit(bag: Bag, keys: string[]): Bag {
  return Object.fromEntries(Object.entries(bag).filter(([key]) => !keys.includes(key)))
}

function withoutLiveTypography(tournament: unknown): Bag {
  const source = asObject(tournament)
  const settings = asObject(source.settings)
  const theme = omit(asObject(settings.theme), ["fonts", "sizes", "backgroundEffects"])
  const images = omit(asObject(theme.images), ["background"])
  return { ...source, settings: { ...omit(settings, ["background"]), theme: { ...theme, images } } }
}

/**
 * Ordered theme levels: tournament → edition → divisions. A completed edition renders the
 * typography, sizes and background it was snapshotted with, so later tournament changes
 * never reach it. Editions completed before snapshots existed keep following the tournament.
 */
export function themeLevels(cascade: ThemeCascade): unknown[] {
  const divisions = Array.isArray(cascade.divisions) ? cascade.divisions : cascade.divisions ? [cascade.divisions] : []
  const edition = asObject(cascade.edition)
  const frozen = isEditionBrandFrozen(edition.status, edition.settings)
    ? readEditionBrandingTheme(edition.settings)
    : null
  if (!frozen) return [cascade.tournament, cascade.edition, ...divisions]

  const snapshot = {
    theme: {
      fonts: frozen.fonts,
      sizes: frozen.sizes,
      images: { background: frozen.background },
      backgroundEffects: frozen.backgroundEffects,
    },
  }
  return [withoutLiveTypography(cascade.tournament), snapshot, cascade.edition, ...divisions]
}

export function googleFontsHref(families: string[], extraWeights: number[] = []): string {
  const weights = [...new Set([400, 600, 700, ...extraWeights])].sort((a, b) => a - b).join(",")
  const query = families.map((name) => `${encodeURIComponent(name).replace(/%20/g, "+")}:${weights}`)
  return `https://fonts.googleapis.com/css?family=${query.join("|")}&display=swap`
}
