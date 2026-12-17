import { BadRequestException, Body, Controller, Get, Inject, Module, Param, Post } from '@nestjs/common';
import { CatalogsService, isCatalogResource } from '@osutourney/catalogs';
import type { Database } from '@osutourney/database';
import { DB_READ } from '../data.module.js';

@Controller('catalogs')
class CatalogsController {
  constructor(private readonly catalogs: CatalogsService) {}

  @Get()
  resources() {
    return { resources: this.catalogs.listResources() };
  }

  @Post(':resource')
  byIds(@Param('resource') resource: string, @Body() body: unknown) {
    if (!isCatalogResource(resource)) throw new BadRequestException('unknown catalog resource');
    const ids = asRecord(body).ids;
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'number')) {
      throw new BadRequestException('ids must be a string array');
    }
    return this.catalogs.byIds(resource, ids);
  }

  @Post(':resource/search')
  search(@Param('resource') resource: string, @Body() body: unknown) {
    if (!isCatalogResource(resource)) throw new BadRequestException('unknown catalog resource');
    const q = asRecord(body).q;
    if (typeof q !== 'string') throw new BadRequestException('q must be a string');
    return this.catalogs.search(resource, q);
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

@Module({
  controllers: [CatalogsController],
  providers: [{
    provide: CatalogsService,
    inject: [DB_READ],
    useFactory: (db: Database) => new CatalogsService(db),
  }],
})
export class CatalogsModule {}
