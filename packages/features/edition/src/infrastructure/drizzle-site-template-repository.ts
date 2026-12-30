import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { SiteTemplateDto, SiteTemplateKey } from '@osutourney/contracts/site-templates';
import type { Database } from '@osutourney/database';
import { siteTemplates } from '@osutourney/database/edition';
import type { FactoryTemplates, SiteTemplateRepository } from '../domain/site-templates.js';

const toDto = (row: typeof siteTemplates.$inferSelect): SiteTemplateDto => ({
  key: row.key as SiteTemplateKey,
  source: row.source,
  edited: row.edited,
  updatedAt: row.updatedAt.toISOString(),
});

export class DrizzleSiteTemplateRepository implements SiteTemplateRepository {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}

  async list() {
    return (await this.dbRead.select().from(siteTemplates)).map(toDto);
  }
  async find(keys: SiteTemplateKey[]) {
    return (await this.dbRead.select().from(siteTemplates).where(inArray(siteTemplates.key, keys))).map(toDto);
  }
  async save(key: SiteTemplateKey, source: string, edited: boolean) {
    const [row] = await this.dbWrite.insert(siteTemplates).values({ key, source, edited })
      .onConflictDoUpdate({ target: siteTemplates.key, set: { source, edited, updatedAt: new Date() } })
      .returning();
    if (!row) throw new Error(`Failed to save site template ${key}`);
    return toDto(row);
  }
  async sync(factory: FactoryTemplates) {
    await this.dbWrite.insert(siteTemplates)
      .values(Object.entries(factory).map(([key, source]) => ({ key, source })))
      .onConflictDoUpdate({
        target: siteTemplates.key,
        set: { source: sql`excluded.source`, updatedAt: new Date() },
        setWhere: and(eq(siteTemplates.edited, false), ne(siteTemplates.source, sql`excluded.source`)),
      });
  }
}

/** Callers get the port, never the class. */
export function createSiteTemplateRepository(...args: ConstructorParameters<typeof DrizzleSiteTemplateRepository>): SiteTemplateRepository {
  return new DrizzleSiteTemplateRepository(...args);
}
