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

export const siteThemeImagesSchema = z.object({
  icon: httpThemeUrl.nullable().optional(),
  cover: httpThemeUrl.nullable().optional(),
  banner: httpThemeUrl.nullable().optional(),
  favicon: httpThemeUrl.nullable().optional(),
  background: httpThemeUrl.nullable().optional(),
}).strict();

/**
 * Shared, whitelisted customization contract: the 14 palette colors + images. Fonts, shape,
 * density and background effects are no longer customizable (the base theme owns them), so
 * those keys are dropped on sanitize. No arbitrary CSS is accepted.
 */
export const siteThemeSchema = z.object({
  colors: siteThemeColorOverridesSchema.optional(),
  images: siteThemeImagesSchema.optional(),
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
