import { describe, expect, it, vi } from 'vitest';
import type { SitePageDto, SitePageInput } from '@osutourney/contracts/site-pages';
import { deleteSitePage, reorderSitePages, upsertSitePage } from './application/site-pages.js';
import { viewOverride, type SitePageRepository } from './domain/site-pages.js';

const scope = { tournamentId: 1, editionId: 2 };
const page = (id: number, extra: Partial<SitePageDto> = {}): SitePageDto => ({
  id, tournament_id: 1, edition_id: 2, viewKey: null, slug: `p${id}`, title: `P${id}`, published: true,
  position: id, bbcode: 'x', seoTitle: null, seoDescription: null, seoKeywords: [], source: 'local',
  externalRef: null, updatedAt: '2026-01-01T00:00:00.000Z', ...extra,
});

function fakeRepo(initial: SitePageDto[]) {
  const rows = [...initial];
  const repo: SitePageRepository = {
    list: async () => [...rows],
    findBySlug: async (_s, slug) => rows.find((r) => r.slug === slug),
    findByViewKey: async (_s, key) => rows.find((r) => r.viewKey === key),
    insert: vi.fn(async (_s, input: SitePageInput, position) => {
      const row = page(rows.length + 10, { slug: input.slug, position });
      rows.push(row);
      return row;
    }),
    update: vi.fn(async (id) => rows.find((r) => r.id === id)),
    delete: vi.fn(async (id) => rows.find((r) => r.id === id)),
    setPositions: vi.fn(async () => {}),
  };
  return repo;
}
const input: SitePageInput = { slug: 'new', title: 'New', published: true, bbcode: '[b]x[/b]', seoKeywords: [] };

describe('site pages use cases', () => {
  it('appends new pages after the last position and audits', async () => {
    const repo = fakeRepo([page(1), page(2)]);
    const audit = vi.fn(async () => {});
    await upsertSitePage(repo, audit, scope, input, '7');
    expect(repo.insert).toHaveBeenCalledWith(scope, input, 3);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'site_page.create' }));
  });
  it('updates when the slug already exists', async () => {
    const repo = fakeRepo([page(1, { slug: 'new' })]);
    await upsertSitePage(repo, vi.fn(async () => {}), scope, input);
    expect(repo.update).toHaveBeenCalled();
    expect(repo.insert).not.toHaveBeenCalled();
  });
  it('reorders ignoring unknown ids and keeping leftovers last', async () => {
    const repo = fakeRepo([page(1), page(2), page(3)]);
    const ordered = await reorderSitePages(repo, vi.fn(async () => {}), scope, [3, 99, 1]);
    expect(ordered).toEqual([3, 1, 2]);
  });
  it('deleting a missing slug is a no-op', async () => {
    const repo = fakeRepo([]);
    expect(await deleteSitePage(repo, vi.fn(async () => {}), scope, 'nope')).toBeUndefined();
  });
  it('only published sheets with bbcode override a static view', () => {
    expect(viewOverride([page(1, { viewKey: 'teams', bbcode: null })], 'teams')).toBeUndefined();
    expect(viewOverride([page(1, { viewKey: 'teams', published: false })], 'teams')).toBeUndefined();
    expect(viewOverride([page(1, { viewKey: 'teams' })], 'teams')?.id).toBe(1);
  });
});
