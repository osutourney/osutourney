import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Database } from '@osutourney/database';
import { sitePages } from '@osutourney/database/edition';
import type { SitePageDto, SitePageInput } from '@osutourney/contracts/site-pages';
import type { SitePageRepository, SitePageScope } from '../domain/site-pages.js';

type Row = typeof sitePages.$inferSelect;

function toDto(row: Row): SitePageDto {
  return {
    id: row.id,
    tournament_id: row.tournament_id,
    edition_id: row.edition_id,
    viewKey: (row.view_key as SitePageDto['viewKey']) ?? null,
    slug: row.slug,
    title: row.title,
    published: row.published,
    position: row.position,
    bbcode: row.bbcode,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    seoKeywords: Array.isArray(row.seoKeywords) ? row.seoKeywords.map(String) : [],
    source: row.source === 'external' ? 'external' : 'local',
    externalRef: row.externalRef,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const scopeWhere = (scope: SitePageScope) =>
  scope.editionId === null
    ? and(eq(sitePages.tournament_id, scope.tournamentId), isNull(sitePages.edition_id))
    : and(eq(sitePages.tournament_id, scope.tournamentId), eq(sitePages.edition_id, scope.editionId));

const fields = (input: SitePageInput) => ({
  view_key: input.viewKey ?? null,
  slug: input.slug,
  title: input.title,
  published: input.published,
  bbcode: input.bbcode,
  seoTitle: input.seoTitle ?? null,
  seoDescription: input.seoDescription ?? null,
  seoKeywords: input.seoKeywords,
});

export class DrizzleSitePageRepository implements SitePageRepository {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}

  async list(scope: SitePageScope) {
    const rows = await this.dbRead.select().from(sitePages).where(scopeWhere(scope))
      .orderBy(asc(sitePages.position), asc(sitePages.id));
    return rows.map(toDto);
  }
  async findBySlug(scope: SitePageScope, slug: string) {
    const [row] = await this.dbRead.select().from(sitePages)
      .where(and(scopeWhere(scope), eq(sitePages.slug, slug))).limit(1);
    return row ? toDto(row) : undefined;
  }
  async findByViewKey(scope: SitePageScope, viewKey: string) {
    const [row] = await this.dbRead.select().from(sitePages)
      .where(and(scopeWhere(scope), eq(sitePages.view_key, viewKey))).limit(1);
    return row ? toDto(row) : undefined;
  }
  async insert(scope: SitePageScope, input: SitePageInput, position: number) {
    const [row] = await this.dbWrite.insert(sitePages).values({
      ...fields(input), tournament_id: scope.tournamentId, edition_id: scope.editionId, position,
    }).returning();
    if (!row) throw new Error('Failed to create site page');
    return toDto(row);
  }
  async update(id: number, input: SitePageInput) {
    const [row] = await this.dbWrite.update(sitePages)
      .set({ ...fields(input), updatedAt: new Date() }).where(eq(sitePages.id, id)).returning();
    return row ? toDto(row) : undefined;
  }
  async delete(id: number) {
    const [row] = await this.dbWrite.delete(sitePages).where(eq(sitePages.id, id)).returning();
    return row ? toDto(row) : undefined;
  }
  async setPositions(scope: SitePageScope, ids: number[]) {
    if (!ids.length) return;
    await this.dbWrite.transaction(async (tx) => {
      for (const [position, id] of ids.entries()) {
        await tx.update(sitePages).set({ position })
          .where(and(scopeWhere(scope), eq(sitePages.id, id)));
      }
    });
  }
}

/** Callers get the port, never the class. */
export function createSitePageRepository(...args: ConstructorParameters<typeof DrizzleSitePageRepository>): SitePageRepository {
  return new DrizzleSitePageRepository(...args);
}
