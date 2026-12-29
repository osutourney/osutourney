import type { AuditWriter } from '@osutourney/audit';
import type { SitePageInput } from '@osutourney/contracts/site-pages';
import { SITE_PAGES_MAX_PER_SCOPE } from '@osutourney/contracts/site-pages';
import {
  SitePageLimitError, sitePagesForViewer, type SitePageRepository, type SitePageScope,
} from '../domain/site-pages.js';

export async function listSitePages(
  repo: SitePageRepository, scope: SitePageScope, options: { publishedOnly?: boolean } = {},
) {
  return sitePagesForViewer(await repo.list(scope), options.publishedOnly ?? false);
}

export async function getSitePageBySlug(
  repo: SitePageRepository, scope: SitePageScope, slug: string, options: { publishedOnly?: boolean } = {},
) {
  const page = await repo.findBySlug(scope, slug);
  if (!page || (options.publishedOnly && !page.published)) return undefined;
  return page;
}

/** Creates the page, or updates the one with the same slug in the scope. */
export async function upsertSitePage(
  repo: SitePageRepository, audit: AuditWriter, scope: SitePageScope, input: SitePageInput, actor_id?: string,
) {
  const existing = await repo.findBySlug(scope, input.slug);
  if (existing) {
    const result = await repo.update(existing.id, input);
    await audit({ actor_id, action: 'site_page.update', entityType: 'site_page', entityId: String(existing.id), before: existing, after: result });
    return result;
  }
  const all = await repo.list(scope);
  if (all.length >= SITE_PAGES_MAX_PER_SCOPE) throw new SitePageLimitError();
  const position = all.reduce((max, page) => Math.max(max, page.position), -1) + 1;
  const result = await repo.insert(scope, input, position);
  await audit({ actor_id, action: 'site_page.create', entityType: 'site_page', entityId: String(result.id), after: result });
  return result;
}

export async function deleteSitePage(
  repo: SitePageRepository, audit: AuditWriter, scope: SitePageScope, slug: string, actor_id?: string,
) {
  const existing = await repo.findBySlug(scope, slug);
  if (!existing) return undefined;
  await repo.delete(existing.id);
  await audit({ actor_id, action: 'site_page.delete', entityType: 'site_page', entityId: String(existing.id), before: existing });
  return existing;
}

/** Unknown ids are ignored; pages missing from `ids` keep their relative order at the end. */
export async function reorderSitePages(
  repo: SitePageRepository, audit: AuditWriter, scope: SitePageScope, ids: number[], actor_id?: string,
) {
  const all = await repo.list(scope);
  const known = new Set(all.map((page) => page.id));
  const ordered = [
    ...ids.filter((id, index) => known.has(id) && ids.indexOf(id) === index),
    ...all.map((page) => page.id).filter((id) => !ids.includes(id)),
  ];
  await repo.setPositions(scope, ordered);
  await audit({ actor_id, action: 'site_page.reorder', entityType: 'site_page', metadata: { ...scope, ids: ordered } });
  return ordered;
}
