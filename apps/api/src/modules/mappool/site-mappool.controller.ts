import { Controller, Get, Inject, NotFoundException, Param, Query } from '@nestjs/common';
import { mappools, type Database } from '@osutourney/database';
import { MappoolService } from '@osutourney/mappool';
import { eq } from 'drizzle-orm';
import { DB_READ } from '../data.module.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

@Controller('site')
export class SiteMappoolController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    private readonly mappools: MappoolService,
  ) {}

  @Get('editions/:editionId/mappools')
  async listPublished(
    @Param('editionId') editionId: string,
    @Query('includeBeatmaps') includeBeatmaps?: string,
    @Query() query: Record<string, string> = {},
  ) {
    const rows = await this.mappools.list(requireEntityId(editionId), {
      publishedOnly: true,
      includeBeatmaps: includeBeatmaps === '1' || includeBeatmaps === 'true',
    });
    return respondList(rows as Array<Record<string, unknown>>, query, { keys: ['name'] });
  }

  @Get('mappools/:id')
  async getPublished(@Param('id') id: string) {
    const pool = await this.mappools.get(requireEntityId(id));
    if (pool && pool.published === false) {
      throw new NotFoundException('Mappool not found');
    }
    return pool;
  }

  @Get('mappools/:id/beatmaps')
  async listBeatmaps(@Param('id') id: string, @Query() query: Record<string, string>) {
    const mappoolId = requireEntityId(id);
    const [pool] = await this.dbRead.select().from(mappools).where(eq(mappools.id, mappoolId)).limit(1);
    if (!pool || pool.published === false) throw new NotFoundException('Mappool not found');
    const beatmaps = (await this.mappools.listBeatmaps(mappoolId)).beatmaps;
    return respondList(beatmaps as Array<Record<string, unknown>>, query, {
      keys: ['title', 'artist', 'mapper', 'version', 'mods', 'slot'],
    });
  }
}