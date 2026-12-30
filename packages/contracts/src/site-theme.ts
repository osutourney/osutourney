import { z } from 'zod';
import { THEME_COLOR_KEYS, themeColorValueSchema, toHexColor } from './branding.js';
import { asRecord, httpUrlSchema } from './json.js';

const httpThemeUrl = httpUrlSchema(2048);

/** `null` means "inherit from the level below" in the tournament → edition → division cascade. */
export const siteThemeColorOverridesSchema = z.object(
  Object.fromEntries(
    THEME_COLOR_KEYS.map((key) => [key, themeColorValueSchema.nullable().optional()]),
  ) as Record<(typeof THEME_COLOR_KEYS)[number], z.ZodOptional<z.ZodNullable<typeof themeColorValueSchema>>>,
).strict();

export const siteThemeImagesSchema = z.object({
  icon: httpThemeUrl.nullable().optional(),
  cover: httpThemeUrl.nullable().optional(),
  banner: httpThemeUrl.nullable().optional(),
  favicon: httpThemeUrl.nullable().optional(),
  background: httpThemeUrl.nullable().optional(),
}).strict();

/** Self-hosted families a tournament may pick for its site; `default` is the platform's. */
export const siteFontSchema = z.enum(['default', 'rounded', 'clean', 'mono']);
export type SiteFont = z.infer<typeof siteFontSchema>;

/**
 * Shared, whitelisted customization contract: the 14 palette colors, images and one of the
 * self-hosted fonts. Shape, density and background effects belong to the base theme, so those
 * keys are dropped on sanitize. No arbitrary CSS is accepted.
 */
export const siteThemeSchema = z.object({
  colors: siteThemeColorOverridesSchema.optional(),
  images: siteThemeImagesSchema.optional(),
  font: siteFontSchema.optional(),
  primaryColor: themeColorValueSchema.nullable().optional(),
  backgroundColor: themeColorValueSchema.nullable().optional(),
}).passthrough();

export const siteThemeOverrideSchema = siteThemeSchema.partial();

export type SiteTheme = z.infer<typeof siteThemeSchema>;
export type SiteThemeOverride = z.infer<typeof siteThemeOverrideSchema>;
export type SiteThemeColors = z.infer<typeof siteThemeColorOverridesSchema>;
export type SiteThemeImages = z.infer<typeof siteThemeImagesSchema>;

export const SITE_THEME_COLOR_KEYS = THEME_COLOR_KEYS;

function assignThemeGroup<T extends Record<string, unknown>>(
  out: SiteTheme,
  key: 'colors' | 'images',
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
  assignThemeGroup(out, 'images', siteThemeImagesSchema, source.images);

  for (const key of ['primaryColor', 'backgroundColor'] as const) {
    const parsed = themeColorValueSchema.safeParse(source[key]);
    if (parsed.success) out[key] = parsed.data;
  }

  const font = siteFontSchema.safeParse(source.font);
  if (font.success) out.font = font.data;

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

/** Colors drawn over the background: another background asks for others. */
const ON_BACKGROUND = ['surface', 'secondary', 'border', 'muted', 'text', 'heading', 'sidebar'] as const;
/** Colors that go with the primary. */
const WITH_PRIMARY = ['accent', 'link'] as const;

/**
 * Palette of a level over the one it inherits. A level that brings its own background or primary
 * does not take the colors that matched the inherited one (green page, blue cards): those it leaves
 * out are derived from its own (`completeThemeColors`).
 */
export function layerThemeColors(base: SiteThemeColors, layer: SiteThemeColors): SiteThemeColors {
  const kept: SiteThemeColors = { ...base };
  const changes = (key: 'background' | 'primary') =>
    layer[key] != null && layer[key]?.toLowerCase() !== base[key]?.toLowerCase();
  if (changes('background')) for (const key of ON_BACKGROUND) delete kept[key];
  if (changes('primary')) for (const key of WITH_PRIMARY) delete kept[key];
  return { ...kept, ...layer };
}

function relativeLuminance(color: string): number {
  const hex = toHexColor(color);
  if (!hex) return 0;
  const [r, g, b] = [1, 3, 5].map((at) => {
    const v = parseInt(hex.slice(at, at + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Readable foreground for a solid brand color. */
export function onSolidColor(background: string, light = '#F5F5F7', dark = '#0B1220'): string {
  return relativeLuminance(background) > 0.45 ? dark : light;
}

/** Fills the colors a palette leaves out with shades of its own background and primary. */
export function completeThemeColors(colors: SiteThemeColors) {
  const primary = colors.primary ?? '#3e9ad6';
  const accent = colors.accent ?? primary;
  const background = colors.background ?? '#0b0f14';
  const text = colors.text ?? onSolidColor(background, '#f8fafc', '#0b1220');
  const tint = (percent: number, neutral: string) =>
    colors.background ? `color-mix(in oklab, ${primary} ${percent}%, ${background})` : neutral;
  return {
    primary,
    accent,
    background,
    text,
    surface: colors.surface ?? tint(10, '#151b23'),
    secondary: colors.secondary ?? tint(18, '#1e293b'),
    border: colors.border ?? tint(26, '#273244'),
    muted: colors.muted ?? (colors.background ? `color-mix(in oklab, ${text} 72%, ${background})` : '#94a3b8'),
    link: colors.link ?? accent,
  };
}
