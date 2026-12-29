import { type SitePageDto } from '@osutourney/contracts/site-pages';
import {
  SITE_TEMPLATE_KEYS,
  siteTemplateKeySchema,
  type SiteTemplateDto,
  type SiteTemplateKey,
} from '@osutourney/contracts/site-templates';
import { describe, expect, it, vi } from 'vitest';
import {
  getSiteSheet, listSiteTemplates, restoreSiteTemplate, saveSiteTemplate,
} from './application/site-templates.js';
import type { SitePageRepository } from './domain/site-pages.js';
import type { FactoryTemplates, SiteTemplateRepository } from './domain/site-templates.js';

const factory = Object.fromEntries(SITE_TEMPLATE_KEYS.map((key) => [key, `factory ${key}`])) as FactoryTemplates;
const scope = { tournamentId: 1, editionId: 5 };

function setup(rows: Array<[SiteTemplateKey, string]> = [], page?: Partial<SitePageDto>) {
  const table = new Map<string, SiteTemplateDto>(
    rows.map(([key, source]) => [key, { key, source, edited: true, updatedAt: 'x' }]),
  );
  const templates: SiteTemplateRepository = {
    list: async () => [...table.values()],
    find: async (keys) => keys.flatMap((key) => table.get(key) ?? []),
    save: async (key, source, edited) => {
      const row = { key, source, edited, updatedAt: 'now' };
      table.set(key, row);
      return row;
    },
    sync: async () => undefined,
  };
  const findByViewKey = vi.fn(async () => page as SitePageDto | undefined);
  return { templates, pages: { findByViewKey } as unknown as SitePageRepository, findByViewKey, audit: vi.fn(async () => undefined) };
}

describe('site templates', () => {
  it('draws the published sheet of the edition', async () => {
    const { templates, pages, findByViewKey } = setup([], { published: true, bbcode: 'mine' });
    expect(await getSiteSheet({ templates, pages, factory }, scope, 'edition:teams'))
      .toEqual({ source: 'mine', custom: true });
    expect(findByViewKey).toHaveBeenCalledWith(scope, 'teams');
  });

  it('draws the shared template for drafts and views nobody customized', async () => {
    const draft = setup([['edition:teams', 'shared']], { published: false, bbcode: 'draft' });
    expect(await getSiteSheet({ ...draft, factory }, scope, 'edition:teams'))
      .toEqual({ source: 'shared', custom: false });
    expect((await getSiteSheet({ ...setup(), factory }, scope, 'edition:teams')).source).toBe('factory edition:teams');
  });

  it('lists every template, without sources', async () => {
    const list = await listSiteTemplates(setup([['edition:teams', 'shared']]).templates, factory);
    expect(list.map((row) => row.key)).toEqual([...SITE_TEMPLATE_KEYS]);
    expect(list.find((row) => row.key === 'edition:teams')).toEqual({ key: 'edition:teams', edited: true, updatedAt: 'x' });
  });

  it('marks a change as edited, and the factory text as not edited', async () => {
    const { templates, audit } = setup();
    expect(await saveSiteTemplate(templates, factory, audit, 'edition:teams', 'new', '7')).toMatchObject({ source: 'new', edited: true });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'site_template.update', entityId: 'edition:teams', actor_id: '7' }));
    expect(await saveSiteTemplate(templates, factory, audit, 'edition:teams', 'factory edition:teams')).toMatchObject({ edited: false });
    await saveSiteTemplate(templates, factory, audit, 'edition:teams', 'new');
    expect(await restoreSiteTemplate(templates, factory, audit, 'edition:teams')).toMatchObject({ source: 'factory edition:teams', edited: false });
  });

  it('knows only the views of the site', () => {
    expect(siteTemplateKeySchema.safeParse('edition:match_detail').success).toBe(true);
    expect(siteTemplateKeySchema.safeParse('edition:nope').success).toBe(false);
  });
});
