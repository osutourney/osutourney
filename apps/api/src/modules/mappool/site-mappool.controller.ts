import { Controller, Get, Inject, NotFoundException, Param, Query } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { MappoolService, readMappool } from '@osutourney/mappool';
import { DB_READ } from '../data.module.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

/** Why a pack failed is for the organizers, not for the public page. */
function publicPool<T extends { rules?: unknown }>(pool: T): T {
  const { mappackError: _staffOnly, ...rules } = (pool.rules ?? {}) as Record<string, unknown>;
  return { ...pool, rules };
}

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
    return respondList((rows as Array<Record<string, unknown>>).map(publicPool), query, { keys: ['name'] });
  }

  @Get('mappools/:id')
  async getPublished(@Param('id') id: string) {
    const pool = await this.mappools.get(requireEntityId(id));
    if (pool && pool.published === false) {
      throw new NotFoundException('Mappool not found');
    }
    return pool && publicPool(pool);
  }

  @Get('mappools/:id/beatmaps')
  async listBeatmaps(@Param('id') id: string, @Query() query: Record<string, string>) {
    const mappoolId = requireEntityId(id);
    const pool = await readMappool(this.dbRead, mappoolId);
    if (!pool || pool.published === false) throw new NotFoundException('Mappool not found');
    const beatmaps = (await this.mappools.listBeatmaps(mappoolId)).beatmaps;
    return respondList(beatmaps as Array<Record<string, unknown>>, query, {
      keys: ['title', 'artist', 'mapper', 'version', 'mods', 'slot'],
    });
  }
}