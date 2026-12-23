import { z } from 'zod';
import { SITE_PAGE_BBCODE_MAX, editionViewKeySchema } from './site-pages.js';

/**
 * The shared sheets of the public site: one default per view and the `ot-*` library they all
 * use. They live in `site_templates`; a tournament or edition only stores a sheet of its own
 * (`site_pages`) when staff customize that view.
 */
export const SITE_TEMPLATE_LIBRARY = 'library';
/** Name of the library in bbxlang's `components` option (`components: { ot }`). */
export const SITE_COMPONENTS_LIBRARY = 'ot';
export const SITE_TEMPLATE_KEYS = [
  SITE_TEMPLATE_LIBRARY,
  'tournament:home',
  ...editionViewKeySchema.options.map((view) => `edition:${view}` as const),
] as const;
export type SiteTemplateKey = (typeof SITE_TEMPLATE_KEYS)[number];
export const siteTemplateKeySchema = z.custom<SiteTemplateKey>(
  (value) => (SITE_TEMPLATE_KEYS as readonly unknown[]).includes(value),
  'Unknown template',
);

export const saveSiteTemplateSchema = z.object({
  source: z.string().min(1).max(SITE_PAGE_BBCODE_MAX).refine((text) => text.trim().length > 0, 'source is empty'),
});

export const siteTemplateSchema = z.object({
  key: siteTemplateKeySchema,
  source: z.string(),
  /** Changed from `/ops`: releases no longer update it. */
  edited: z.boolean(),
  updatedAt: z.string().nullable(),
});
export type SiteTemplateDto = z.infer<typeof siteTemplateSchema>;
export type SiteTemplateSummaryDto = Omit<SiteTemplateDto, 'source'>;

/** What the site needs to draw a view: its sheet (own or shared) and the library. */
export const siteSheetSchema = z.object({
  source: z.string(),
  components: z.string(),
  /** The sheet belongs to this tournament or edition. */
  custom: z.boolean(),
});
export type SiteSheetDto = z.infer<typeof siteSheetSchema>;
