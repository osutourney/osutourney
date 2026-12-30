import { z } from 'zod';
import { asRecord } from './json.js';
import { patchedEditionSettings, readEditionSettings } from './stored-edition-settings.js';
import { readTournamentSettings } from './stored-tournament-settings.js';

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
  const settings = readTournamentSettings(tournament.settings);
  return {
    icon: pickUrl(settings.icon) ?? pickUrl(tournament.logoUrl),
    cover: pickUrl(settings.cover),
    banner: pickUrl(settings.banner),
    favicon: pickUrl(settings.favicon),
  };
}

/** Normalises a CSS colour to `#rrggbb` (alpha dropped); null for non-hex values. */
export function toHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
  if (!m) return null;
  let hex = m[1]!.toLowerCase();
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  return "#" + hex.slice(0, 6);
}

/** Card/site accent of a tournament: `colors.primary`, else `colors.accent` (hex only). */
export function pickBrandColor(settings: unknown): string | null {
  const colors = asRecord(readTournamentSettings(settings).colors);
  return toHexColor(colors.primary) ?? toHexColor(colors.accent);
}

/**
 * Brand colour of an edition. Completed editions keep the colour frozen in
 * `edition.settings.colors` when present; otherwise the tournament colour is used.
 */
export function resolveEditionBrandColor(input: {
  status: unknown;
  editionSettings?: unknown;
  tournament: { settings?: unknown };
}): string | null {
  const live = pickBrandColor(input.tournament.settings);
  if (!isEditionBrandFrozen(input.status, input.editionSettings)) return live;
  return pickBrandColor(input.editionSettings) ?? live;
}

/**
 * Frozen editions ignore tournament branding changes. `completed` freezes; an `archived`
 * edition stays frozen only if it was snapshotted earlier (completed -> archived).
 */
export function isEditionBrandFrozen(status: unknown, editionSettings: unknown): boolean {
  if (status === 'completed') return true;
  return status === 'archived' && typeof readEditionSettings(editionSettings).brandingSnapshotAt === 'string';
}

/** The background image frozen with the colors when an edition completes. */
export type BrandingThemeSnapshot = {
  background: string | null;
  font?: string;
};

/** Reads the tournament's uploaded background (`settings.theme.images.background` / `settings.background`). */
export function pickBrandingTheme(tournamentSettings: unknown): BrandingThemeSnapshot {
  const settings = readTournamentSettings(tournamentSettings);
  const theme = asRecord(settings.theme);
  return {
    background: pickUrl(asRecord(theme.images).background) ?? pickUrl(settings.background),
    ...(typeof theme.font === 'string' ? { font: theme.font } : {}),
  };
}

/** The frozen background of a completed edition, when it was snapshotted. */
export function readEditionBrandingTheme(editionSettings: unknown): BrandingThemeSnapshot | null {
  const snapshot = asRecord(readEditionSettings(editionSettings).brandingTheme);
  if (Object.keys(snapshot).length === 0) return null;
  return {
    background: pickUrl(snapshot.background),
    ...(typeof snapshot.font === 'string' ? { font: snapshot.font } : {}),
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
    colors: pickThemeColors(readTournamentSettings(tournament.settings).colors),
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
  return patchedEditionSettings(editionSettings, {
    colors: snapshot.colors,
    branding: snapshot.branding,
    brandingTheme: snapshot.theme,
    brandingSnapshotAt: snapshot.brandingSnapshotAt,
  });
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
  const snapshot = asRecord(readEditionSettings(input.editionSettings).branding);
  return {
    icon: pickUrl(snapshot.icon) ?? live.icon,
    cover: pickUrl(snapshot.cover) ?? live.cover,
    banner: pickUrl(snapshot.banner) ?? live.banner,
    favicon: pickUrl(snapshot.favicon) ?? live.favicon,
  };
}
