import { catalogByIdsSchema, catalogSearchSchema } from '@osutourney/contracts/api-inputs';
import { BadRequestException, Body, Controller, Get, Inject, Module, Param, Post, Req, UseGuards } from '@nestjs/common';
import { CatalogsService, isCatalogResource } from '@osutourney/catalogs';
import type { Database } from '@osutourney/database';
import { DB_READ } from '../data.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { OptionalJwtAuthGuard, IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { CatalogAccessService } from './catalog-access.service.js';

/** Public entities are open; staff-only resources are scoped to the caller's editions. */
@Controller('catalogs')
@UseGuards(OptionalJwtAuthGuard)
class CatalogsController {
  constructor(
    private readonly catalogs: CatalogsService,
    private readonly access: CatalogAccessService,
  ) {}

  @Get()
  resources() {
    return { resources: this.catalogs.listResources() };
  }

  @Post(':resource')
  async byIds(@Param('resource') resource: string, @Body() body: unknown, @Req() request: { userId?: string }) {
    if (!isCatalogResource(resource)) throw new BadRequestException('unknown catalog resource');
    const { ids } = catalogByIdsSchema.parse(body);
    return this.access.visibleRows(resource, await this.catalogs.byIds(resource, ids), request.userId);
  }

  @Post(':resource/search')
  async search(@Param('resource') resource: string, @Body() body: unknown, @Req() request: { userId?: string }) {
    if (!isCatalogResource(resource)) throw new BadRequestException('unknown catalog resource');
    const { q, limit } = catalogSearchSchema.parse(body);
    // Cut after the access filter: rows the caller may not see do not use up the limit.
    const rows = await this.access.visibleRows(resource, await this.catalogs.search(resource, q), request.userId);
    return rows.slice(0, limit);
  }
}


@Module({
  imports: [IdentityModule, RosterModule, GuildAdminModule, PlatformModule],
  controllers: [CatalogsController],
  providers: [CatalogAccessService, {
    provide: CatalogsService,
    inject: [DB_READ],
    useFactory: (db: Database) => new CatalogsService(db),
  }],
})
export class CatalogsModule {}
