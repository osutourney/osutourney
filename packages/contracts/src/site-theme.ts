import { z } from 'zod';
import { THEME_COLOR_KEYS, themeColorValueSchema } from './branding.js';
import { asRecord, httpUrlSchema } from './json.js';

const httpThemeUrl = httpUrlSchema(2048);

/** `null` means "inherit from the level below" in the tournament → edition → division cascade. */
export const siteThemeColorOverridesSchema = z.object(
  Object.fromEntries(
    THEME_COLOR_KEYS.map((key) => [key, themeColorValueSchema.nullable().optional()]),
  ) as Record<(typeof THEME_COLOR_KEYS)[number], z.ZodOptional<z.ZodNullable<typeof themeColorValueSchema>>>,
).strict();

export const siteThemeFontsSchema = z.object({
  bodyFont: z.string().trim().min(1).max(128).nullable().optional(),
  headingFont: z.string().trim().min(1).max(128).nullable().optional(),
  googleBodyFont: z.string().trim().min(1).max(80).nullable().optional(),
  googleHeadingFont: z.string().trim().min(1).max(80).nullable().optional(),
  customFontUrl: httpThemeUrl.nullable().optional(),
  /** Which text the custom font file replaces. Defaults to `both` when a URL is set. */
  customFontRole: z.enum(['body', 'heading', 'both']).nullable().optional(),
  /** Uploaded font files, one per role. They win over the Google / system choice for that role. */
  bodyFontFile: httpThemeUrl.nullable().optional(),
  headingFontFile: httpThemeUrl.nullable().optional(),
  bodyWeight: z.number().int().min(100).max(900).nullable().optional(),
  headingWeight: z.number().int().min(100).max(900).nullable().optional(),
  /** Base font size in px (body text). */
  baseSize: z.number().min(14).max(20).nullable().optional(),
  /** Multiplier on heading sizes; 1 keeps the design tokens. */
  headingScale: z.number().min(0.85).max(1.4).nullable().optional(),
  lineHeight: z.number().min(1.2).max(2).nullable().optional(),
  /** Letter spacing in em. */
  letterSpacing: z.number().min(-0.03).max(0.12).nullable().optional(),
}).strict();

export const THEME_RADIUS_STEPS = ['none', 'sm', 'md', 'lg', 'xl', 'full'] as const;
const radiusStep = z.enum(THEME_RADIUS_STEPS);

export const siteThemeSizesSchema = z.object({
  /** Multiplier applied to the spacing scale; 1 keeps the design tokens. */
  scale: z.number().min(0.8).max(1.3).nullable().optional(),
  radius: radiusStep.nullable().optional(),
  /** Exact corner radius in px; wins over the `radius` step. */
  radiusPx: z.number().min(0).max(32).nullable().optional(),
  /** Per-group corner radius; a missing group follows `radius`. */
  radiusButtons: radiusStep.nullable().optional(),
  radiusCards: radiusStep.nullable().optional(),
  radiusInputs: radiusStep.nullable().optional(),
  density: z.enum(['compact', 'comfortable', 'spacious']).nullable().optional(),
  borderWidth: z.enum(['thin', 'default', 'thick']).nullable().optional(),
  shadow: z.enum(['none', 'soft', 'strong']).nullable().optional(),
  cardStyle: z.enum(['flat', 'outlined', 'elevated', 'glass']).nullable().optional(),
  /**
   * Ambient page glow strength (platform body gradients).
   * `flat` clears atmosphere; `soft` matches the default platform look; `vivid` densifies it.
   */
  atmosphere: z.enum(['flat', 'soft', 'vivid']).nullable().optional(),
  /** Meta chips / pill tags: subtle = softer, pill = round (default), bold = stronger accent. */
  chipStyle: z.enum(['subtle', 'pill', 'bold']).nullable().optional(),
  contentWidth: z.enum(['narrow', 'default', 'wide']).nullable().optional(),
}).strict();

export const siteThemeImagesSchema = z.object({
  icon: httpThemeUrl.nullable().optional(),
  cover: httpThemeUrl.nullable().optional(),
  banner: httpThemeUrl.nullable().optional(),
  favicon: httpThemeUrl.nullable().optional(),
  background: httpThemeUrl.nullable().optional(),
}).strict();

/**
 * Filters and overlay for the page background image. Applied on a dedicated layer
 * so text and chrome stay sharp. Empty / null clears each key.
 */
export const siteThemeBackgroundEffectsSchema = z.object({
  /** CSS blur in px. */
  blur: z.number().min(0).max(40).nullable().optional(),
  /** CSS brightness multiplier (1 = unchanged). */
  brightness: z.number().min(0.4).max(1.6).nullable().optional(),
  /** CSS contrast multiplier (1 = unchanged). */
  contrast: z.number().min(0.5).max(1.5).nullable().optional(),
  /** CSS saturate multiplier (1 = unchanged). */
  saturate: z.number().min(0).max(2).nullable().optional(),
  /** Background image opacity (1 = fully visible). */
  opacity: z.number().min(0).max(1).nullable().optional(),
  /** Optional tint colour drawn over the image. */
  overlay: themeColorValueSchema.nullable().optional(),
  /** Opacity of the tint overlay (0 = no tint). */
  overlayOpacity: z.number().min(0).max(1).nullable().optional(),
}).strict();

/**
 * Shared, whitelisted customization contract. No arbitrary CSS is accepted.
 * Legacy flat keys are kept so existing portal themes keep loading while the UI
 * writes the grouped form.
 */
export const siteThemeSchema = z.object({
  colors: siteThemeColorOverridesSchema.optional(),
  fonts: siteThemeFontsSchema.optional(),
  sizes: siteThemeSizesSchema.optional(),
  images: siteThemeImagesSchema.optional(),
  backgroundEffects: siteThemeBackgroundEffectsSchema.optional(),
  primaryColor: themeColorValueSchema.nullable().optional(),
  backgroundColor: themeColorValueSchema.nullable().optional(),
  fontFamily: z.string().trim().min(1).max(128).nullable().optional(),
}).passthrough();

export const siteThemeOverrideSchema = siteThemeSchema.partial();

export type SiteTheme = z.infer<typeof siteThemeSchema>;
export type SiteThemeOverride = z.infer<typeof siteThemeOverrideSchema>;
export type SiteThemeColors = z.infer<typeof siteThemeColorOverridesSchema>;
export type SiteThemeFonts = z.infer<typeof siteThemeFontsSchema>;
export type SiteThemeSizes = z.infer<typeof siteThemeSizesSchema>;
export type SiteThemeImages = z.infer<typeof siteThemeImagesSchema>;
export type SiteThemeBackgroundEffects = z.infer<typeof siteThemeBackgroundEffectsSchema>;

export const SITE_THEME_COLOR_KEYS = THEME_COLOR_KEYS;

function assignThemeGroup<T extends Record<string, unknown>>(
  out: SiteTheme,
  key: 'colors' | 'fonts' | 'sizes' | 'images' | 'backgroundEffects',
  schema: z.ZodType<T>,
  raw: unknown,
): void {
  const parsed = schema.safeParse(asRecord(raw));
  if (!parsed.success) return;
  if (!Object.values(parsed.data).some((entry) => entry !== undefined)) return;
  out[key] = parsed.data as SiteTheme[typeof key];
}

/**
 * Server-side whitelist. Unknown keys and invalid values are dropped instead of
 * failing the request, so older portal themes keep loading safely.
 */
export function sanitizeSiteTheme(value: unknown): SiteTheme {
  const source = asRecord(value);
  const out: SiteTheme = {};

  assignThemeGroup(out, 'colors', siteThemeColorOverridesSchema, source.colors);
  assignThemeGroup(out, 'fonts', siteThemeFontsSchema, source.fonts);
  assignThemeGroup(out, 'sizes', siteThemeSizesSchema, source.sizes);
  assignThemeGroup(out, 'images', siteThemeImagesSchema, source.images);
  assignThemeGroup(out, 'backgroundEffects', siteThemeBackgroundEffectsSchema, source.backgroundEffects);

  for (const key of ['primaryColor', 'backgroundColor'] as const) {
    const parsed = themeColorValueSchema.safeParse(source[key]);
    if (parsed.success) out[key] = parsed.data;
  }
  const legacyFont = z.string().trim().min(1).max(128).safeParse(source.fontFamily);
  if (legacyFont.success) out.fontFamily = legacyFont.data;

  const settings = asRecord(source.settings);
  const modules = asRecord(settings.modules);
  const cleanModules: Record<string, boolean> = {};
  for (const [key, entry] of Object.entries(modules)) {
    if (typeof entry === 'boolean') cleanModules[key] = entry;
  }
  if (Object.keys(cleanModules).length > 0) {
    out.settings = { modules: cleanModules };
  }
  return out;
}
