import { z } from 'zod';
import { asRecord } from './json.js';

/**
 * Tournament branding is the single source of truth for card/site brand (assets + palette).
 * Editions follow it live (draft | registration | active | archived) and freeze a snapshot
 * only when they transition to `completed`.
 */
export const THEME_COLOR_KEYS = [
  'primary', 'secondary', 'accent', 'background', 'text', 'surface', 'muted', 'border', 'link',
  'heading', 'sidebar', 'success', 'warning', 'danger',
] as const;
export type ThemeColorKey = (typeof THEME_COLOR_KEYS)[number];

export const BRAND_ASSET_KINDS = ['icon', 'cover', 'banner', 'favicon'] as const;
export type BrandAssetKind = (typeof BRAND_ASSET_KINDS)[number];

const CSS_COLOR = /^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\([^)]{1,48}\)|hsla?\([^)]{1,48}\)|transparent)$/i;

export const themeColorValueSchema = z.string().trim().max(64).regex(CSS_COLOR);

export const themeColorsSchema = z.object({
  primary: themeColorValueSchema.optional(),
  secondary: themeColorValueSchema.optional(),
  accent: themeColorValueSchema.optional(),
  background: themeColorValueSchema.optional(),
  text: themeColorValueSchema.optional(),
  surface: themeColorValueSchema.optional(),
  muted: themeColorValueSchema.optional(),
  border: themeColorValueSchema.optional(),
  link: themeColorValueSchema.optional(),
  heading: themeColorValueSchema.optional(),
  sidebar: themeColorValueSchema.optional(),
  success: themeColorValueSchema.optional(),
  warning: themeColorValueSchema.optional(),
  danger: themeColorValueSchema.optional(),
});
export type ThemeColors = z.infer<typeof themeColorsSchema>;

export const brandAssetsSchema = z.object({
  icon: z.string().nullable().optional(),
  cover: z.string().nullable().optional(),
  banner: z.string().nullable().optional(),
  favicon: z.string().nullable().optional(),
});
/** Always populated by `pickTournamentBrandAssets` (null when missing). */
export type BrandAssets = {
  icon: string | null;
  cover: string | null;
  banner: string | null;
  favicon: string | null;
};

/** `PATCH /dashboard/tournaments/:id/theme` body. */
export const patchTournamentThemeSchema = z.object({
  colors: themeColorsSchema,
  theme: z.record(z.unknown()).optional(),
});

function pickUrl(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Keep only known ThemeColors keys with valid CSS color values. Never throws. */
export function pickThemeColors(value: unknown): ThemeColors {
  const source = asRecord(value);
  const out: ThemeColors = {};
  for (const key of THEME_COLOR_KEYS) {
    const raw = source[key];
    if (typeof raw !== 'string') continue;
    const parsed = themeColorValueSchema.safeParse(raw);
    if (parsed.success) out[key] = parsed.data;
  }
  return out;
}

/** Assets uploaded on the tournament (`logoUrl` column mirrors `settings.icon`). */
export function pickTournamentBrandAssets(
  tournament: { logoUrl?: unknown; settings?: unknown },
): BrandAssets {
  const settings = asRecord(tournament.settings);
  return {
    icon: pickUrl(settings.icon) ?? pickUrl(tournament.logoUrl),
    cover: pickUrl(settings.cover),
    banner: pickUrl(settings.banner),
    favicon: pickUrl(settings.favicon),
  };
}

/**
 * Frozen editions ignore tournament branding changes. `completed` freezes; an `archived`
 * edition stays frozen only if it was snapshotted earlier (completed -> archived).
 */
export function isEditionBrandFrozen(status: unknown, editionSettings: unknown): boolean {
  if (status === 'completed') return true;
  return status === 'archived' && typeof asRecord(editionSettings).brandingSnapshotAt === 'string';
}

/** Typography, sizes, background and its effects frozen with the colors when an edition completes. */
export type BrandingThemeSnapshot = {
  fonts: Record<string, unknown>;
  sizes: Record<string, unknown>;
  background: string | null;
  backgroundEffects: Record<string, unknown>;
};

/** Reads the tournament's `settings.theme` (fonts, sizes, effects) and uploaded background. */
export function pickBrandingTheme(tournamentSettings: unknown): BrandingThemeSnapshot {
  const settings = asRecord(tournamentSettings);
  const theme = asRecord(settings.theme);
  return {
    fonts: { ...asRecord(theme.fonts) },
    sizes: { ...asRecord(theme.sizes) },
    background: pickUrl(asRecord(theme.images).background) ?? pickUrl(settings.background),
    backgroundEffects: { ...asRecord(theme.backgroundEffects) },
  };
}

/** The frozen typography/sizes/background of a completed edition, when it was snapshotted. */
export function readEditionBrandingTheme(editionSettings: unknown): BrandingThemeSnapshot | null {
  const snapshot = asRecord(asRecord(editionSettings).brandingTheme);
  if (Object.keys(snapshot).length === 0) return null;
  return {
    fonts: asRecord(snapshot.fonts),
    sizes: asRecord(snapshot.sizes),
    background: pickUrl(snapshot.background),
    backgroundEffects: asRecord(snapshot.backgroundEffects),
  };
}

export type EditionBrandingSnapshot = {
  colors: ThemeColors;
  branding: BrandAssets;
  theme: BrandingThemeSnapshot;
  brandingSnapshotAt: string;
};

/** Edition snapshot written when an edition transitions to `completed`. */
export function buildEditionBrandingSnapshot(
  tournament: { logoUrl?: unknown; settings?: unknown },
  now: Date = new Date(),
): EditionBrandingSnapshot {
  return {
    colors: pickThemeColors(asRecord(tournament.settings).colors),
    branding: pickTournamentBrandAssets(tournament),
    theme: pickBrandingTheme(tournament.settings),
    brandingSnapshotAt: now.toISOString(),
  };
}

/** `edition.settings` after freezing: keeps unrelated keys and adds the snapshot ones. */
export function withBrandingSnapshot(
  editionSettings: unknown,
  snapshot: EditionBrandingSnapshot,
): Record<string, unknown> {
  return {
    ...asRecord(editionSettings),
    branding: snapshot.branding,
    brandingTheme: snapshot.theme,
    brandingSnapshotAt: snapshot.brandingSnapshotAt,
  };
}

/**
 * Card / site media for an edition.
 * - live statuses: tournament assets only
 * - frozen (completed): `edition.settings.branding`, falling back to tournament for unsnapshotted legacy rows
 */
export function resolveEditionBrandMedia(input: {
  status: unknown;
  editionSettings?: unknown;
  tournament: { logoUrl?: unknown; settings?: unknown };
}): BrandAssets {
  const live = pickTournamentBrandAssets(input.tournament);
  if (!isEditionBrandFrozen(input.status, input.editionSettings)) return live;
  const snapshot = asRecord(asRecord(input.editionSettings).branding);
  return {
    icon: pickUrl(snapshot.icon) ?? live.icon,
    cover: pickUrl(snapshot.cover) ?? live.cover,
    banner: pickUrl(snapshot.banner) ?? live.banner,
    favicon: pickUrl(snapshot.favicon) ?? live.favicon,
  };
}
