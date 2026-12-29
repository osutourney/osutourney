import type { AuditWriter } from '@osutourney/audit';
import {
  SITE_TEMPLATE_KEYS,
  type SiteSheetDto,
  type SiteTemplateDto,
  type SiteTemplateKey,
  type SiteTemplateSummaryDto,
} from '@osutourney/contracts/site-templates';
import type { SitePageRepository, SitePageScope } from '../domain/site-pages.js';
import type { FactoryTemplates, SiteTemplateRepository } from '../domain/site-templates.js';

export type { FactoryTemplates, SiteTemplateRepository } from '../domain/site-templates.js';

const fromFactory = (factory: FactoryTemplates, key: SiteTemplateKey): SiteTemplateDto =>
  ({ key, source: factory[key], edited: false, updatedAt: null });

/** Every template in site order; one missing in the table counts as its factory sheet. */
export async function listSiteTemplates(
  repo: SiteTemplateRepository, factory: FactoryTemplates,
): Promise<SiteTemplateSummaryDto[]> {
  const rows = new Map((await repo.list()).map((row) => [row.key, row]));
  return SITE_TEMPLATE_KEYS.map((key) => {
    const { source: _source, ...summary } = rows.get(key) ?? fromFactory(factory, key);
    return summary;
  });
}

export async function getSiteTemplate(
  repo: SiteTemplateRepository, factory: FactoryTemplates, key: SiteTemplateKey,
): Promise<SiteTemplateDto> {
  const [row] = await repo.find([key]);
  return row ?? fromFactory(factory, key);
}

/** The sheet a view renders with: the one its staff published, else the shared template. */
export async function getSiteSheet(
  deps: { pages: SitePageRepository; templates: SiteTemplateRepository; factory: FactoryTemplates },
  scope: SitePageScope,
  key: SiteTemplateKey,
): Promise<SiteSheetDto> {
  const view = key.slice(key.indexOf(':') + 1);
  const page = await deps.pages.findByViewKey(scope, view);
  if (page?.published && page.bbcode) return { source: page.bbcode, custom: true };
  return { source: (await getSiteTemplate(deps.templates, deps.factory, key)).source, custom: false };
}

export async function saveSiteTemplate(
  repo: SiteTemplateRepository, factory: FactoryTemplates, audit: AuditWriter,
  key: SiteTemplateKey, source: string, actor_id?: string,
): Promise<SiteTemplateDto> {
  const before = await getSiteTemplate(repo, factory, key);
  const after = await repo.save(key, source, source !== factory[key]);
  await audit({ actor_id, action: 'site_template.update', entityType: 'site_template', entityId: key, before, after });
  return after;
}

/** Back to the factory sheet; from then on releases update it again. */
export async function restoreSiteTemplate(
  repo: SiteTemplateRepository, factory: FactoryTemplates, audit: AuditWriter,
  key: SiteTemplateKey, actor_id?: string,
): Promise<SiteTemplateDto> {
  const before = await getSiteTemplate(repo, factory, key);
  const after = await repo.save(key, factory[key], false);
  await audit({ actor_id, action: 'site_template.restore', entityType: 'site_template', entityId: key, before, after });
  return after;
}
