import {
  BadRequestException, Body, Controller, Delete, Get, Inject, Injectable, Module, NotFoundException, Param, Put, Req,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { createAuditWriter } from '@osutourney/audit';
import { loadEnv } from '@osutourney/config';
import {
  SITE_TEMPLATE_LIBRARY, saveSiteTemplateSchema, siteTemplateKeySchema, type SiteTemplateKey,
} from '@osutourney/contracts';
import type { Database } from '@osutourney/database';
import {
  DrizzleEditionRepository, DrizzleSitePageRepository, DrizzleSiteTemplateRepository, getSiteSheet, getSiteTemplate,
  listSiteTemplates, restoreSiteTemplate, saveSiteTemplate, type FactoryTemplates,
} from '@osutourney/edition';
import { createLogger } from '@osutourney/observability';
import { readFactoryTemplates } from '@osutourney/site-templates';
import { resolveEditionId } from '@osutourney/tournament';
import type { Request } from 'express';
import { requireEntityId } from '../../entity-id.js';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformAdminOnly } from '../platform/platform-admin.decorator.js';
import { PlatformModule } from '../platform/platform.module.js';

type AuthRequest = Request & { userId?: string };
type ViewKey = Exclude<SiteTemplateKey, typeof SITE_TEMPLATE_LIBRARY>;

const env = loadEnv();
const logger = createLogger('api.site-templates', env.LOG_LEVEL);

function templateKey(raw: string): SiteTemplateKey {
  const parsed = siteTemplateKeySchema.safeParse(raw);
  if (!parsed.success) throw new NotFoundException('Template not found');
  return parsed.data;
}

/** The shared sheets of the site, read from `site_templates` on every request (no cache to clear). */
@Injectable()
export class SiteTemplatesService implements OnApplicationBootstrap {
  private factory: FactoryTemplates = readFactoryTemplates();

  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  private templates() { return new DrizzleSiteTemplateRepository(this.dbRead, this.dbWrite); }

  async onApplicationBootstrap() {
    try {
      await this.templates().sync(this.factory);
    } catch (error) {
      // Reads fall back to the factory sheets, so the site still works.
      logger.error('site_templates.sync_failed', { error: error instanceof Error ? error.message : String(error) });
    }
  }

  /** In development the `.bbx` files are the thing being edited: a saved file shows on reload. */
  private async fresh(): Promise<FactoryTemplates> {
    if (env.NODE_ENV === 'development') {
      this.factory = readFactoryTemplates();
      await this.templates().sync(this.factory);
    }
    return this.factory;
  }

  async list() { return listSiteTemplates(this.templates(), await this.fresh()); }
  async get(key: SiteTemplateKey) { return getSiteTemplate(this.templates(), await this.fresh(), key); }
  async save(key: SiteTemplateKey, source: string, actor?: string) {
    return saveSiteTemplate(this.templates(), await this.fresh(), createAuditWriter(this.dbWrite), key, source, actor);
  }
  async restore(key: SiteTemplateKey, actor?: string) {
    return restoreSiteTemplate(this.templates(), await this.fresh(), createAuditWriter(this.dbWrite), key, actor);
  }

  async editionSheet(id: string, view: string) {
    const editionId = await resolveEditionId(this.dbRead, requireEntityId(id, 'Edition'));
    const row = editionId ? await new DrizzleEditionRepository(this.dbRead, this.dbWrite).get(editionId) : undefined;
    if (!editionId || !row) throw new NotFoundException('Edition not found');
    return this.sheet({ tournamentId: Number(row.edition.tournament_id), editionId }, templateKey(`edition:${view}`) as ViewKey);
  }
  async tournamentSheet(id: string, view: string) {
    return this.sheet({ tournamentId: requireEntityId(id, 'Tournament'), editionId: null }, templateKey(`tournament:${view}`) as ViewKey);
  }
  private async sheet(scope: { tournamentId: number; editionId: number | null }, key: ViewKey) {
    const factory = await this.fresh();
    const pages = new DrizzleSitePageRepository(this.dbRead, this.dbWrite);
    return getSiteSheet({ pages, templates: this.templates(), factory }, scope, key);
  }
}

@Controller('site')
class SiteSheetsController {
  constructor(private readonly templates: SiteTemplatesService) {}

  /** Sheet and library a view renders with: the published one of the edition, else the shared one. */
  @Get('editions/:id/sheets/:view')
  edition(@Param('id') id: string, @Param('view') view: string) { return this.templates.editionSheet(id, view); }

  @Get('tournaments/:id/sheets/:view')
  tournament(@Param('id') id: string, @Param('view') view: string) { return this.templates.tournamentSheet(id, view); }

  /** One shared template: `library`, `tournament:home` or `edition:<view>`. */
  @Get('templates/:key')
  template(@Param('key') key: string) { return this.templates.get(templateKey(key)); }
}

@Controller('ops/site-templates')
@PlatformAdminOnly('owner', 'operations')
class OpsSiteTemplatesController {
  constructor(private readonly templates: SiteTemplatesService) {}

  @Get()
  list() { return this.templates.list(); }

  @Put(':key')
  save(@Param('key') key: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const parsed = saveSiteTemplateSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid template');
    return this.templates.save(templateKey(key), parsed.data.source, request.userId);
  }

  /** Back to the sheet shipped with the code. */
  @Delete(':key')
  restore(@Param('key') key: string, @Req() request: AuthRequest) {
    return this.templates.restore(templateKey(key), request.userId);
  }
}

@Module({
  imports: [IdentityModule, PlatformModule],
  controllers: [SiteSheetsController, OpsSiteTemplatesController],
  providers: [SiteTemplatesService],
})
export class SiteTemplatesModule {}
