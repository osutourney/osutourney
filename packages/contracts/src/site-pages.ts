import { z } from 'zod';

/** BBCode source cap per page (bytes of UTF-16 units; the editor shows the remaining budget). */
export const SITE_PAGE_BBCODE_MAX = 64 * 1024;
export const SITE_PAGES_MAX_PER_SCOPE = 50;

/** Static edition views a sheet can override. Same keys the public site routes. */
export const editionViewKeySchema = z.enum([
  'home', 'rules', 'about', 'schedule', 'events', 'matches', 'match_detail', 'standings', 'brackets', 'groups',
  'teams', 'team_detail', 'players', 'player_detail', 'staff', 'mappools', 'mappool_detail', 'rounds',
  'lobbies', 'stats', 'free_agents', 'register', 'screening', 'my_team', 'sidebar',
]);
/** Tournament hub views a sheet can override. */
export const tournamentViewKeySchema = z.enum(['home']);
export const siteViewKeySchema = z.union([editionViewKeySchema, tournamentViewKeySchema]);
export type SiteViewKey = z.infer<typeof siteViewKeySchema>;

/** `local` = authored here; `external` = synced from an external BBCode editor (see `externalRef`). */
export const sitePageSourceSchema = z.enum(['local', 'external']);

const slugSchema = z.string().trim().min(1).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case');

export const sitePageInputSchema = z.object({
  /** Set to override a static view; omit for a free custom page at `/pages/:slug`. */
  viewKey: siteViewKeySchema.nullable().optional(),
  slug: slugSchema,
  title: z.string().trim().min(1).max(128),
  published: z.boolean().default(false),
  /** `null` on a view page = keep rendering the static view. */
  bbcode: z.string().max(SITE_PAGE_BBCODE_MAX).nullable().default(null),
  seoTitle: z.string().trim().max(70).nullable().optional(),
  seoDescription: z.string().trim().max(160).nullable().optional(),
  seoKeywords: z.array(z.string().trim().min(1).max(40)).max(16).default([]),
}).superRefine((page, ctx) => {
  if (!page.viewKey && !page.bbcode) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'custom pages need bbcode', path: ['bbcode'] });
  }
});
export type SitePageInput = z.infer<typeof sitePageInputSchema>;

export const sitePageSchema = z.object({
  id: z.number().int().positive(),
  tournament_id: z.number().int().positive(),
  edition_id: z.number().int().positive().nullable(),
  viewKey: siteViewKeySchema.nullable(),
  slug: slugSchema,
  title: z.string(),
  published: z.boolean(),
  position: z.number().int().nonnegative(),
  bbcode: z.string().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  seoKeywords: z.array(z.string()),
  source: sitePageSourceSchema,
  externalRef: z.string().nullable(),
  updatedAt: z.string(),
});
export type SitePageDto = z.infer<typeof sitePageSchema>;

export const upsertSitePageSchema = z.object({ page: sitePageInputSchema });
export const reorderSitePagesSchema = z.object({
  /** Page ids in their new order. */
  ids: z.array(z.number().int().positive()).min(1).max(SITE_PAGES_MAX_PER_SCOPE),
});

/**
 * BBCode sheet that overrides a static view, or `undefined` to render the static module.
 * A view page with `bbcode: null` means "keep the static view".
 */
export function viewOverride(pages: SitePageDto[], viewKey: SiteViewKey): SitePageDto | undefined {
  return pages.find((page) => page.viewKey === viewKey && page.published && page.bbcode);
}

/** What the sheet editor posts to its preview frame (same origin, `postMessage`). */
export const SHEET_PREVIEW_READY = "sheet-preview:ready";
export const SHEET_PREVIEW_RENDER = "sheet-preview:render";

export const sheetPreviewMessageSchema = z.object({
  type: z.literal(SHEET_PREVIEW_RENDER),
  /** The view tree of bbxlang: plain JSON. */
  view: z.object({}).passthrough(),
  themeStyle: z.record(z.string(), z.string()),
  locale: z.string(),
  /** The public surface the sheet is drawn on. */
  surface: z.enum(["edition", "tournament"]),
  title: z.string(),
});

export type SheetPreviewMessage = z.infer<typeof sheetPreviewMessageSchema>;
