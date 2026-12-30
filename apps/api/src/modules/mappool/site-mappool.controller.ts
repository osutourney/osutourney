import { PoolReads } from './pool-reads.js';
import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { MappoolService } from '@osutourney/mappool';
import { requireEntityId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

/** Why a pack failed is for the organizers, not for the public page. */
function publicPool<T extends { rules?: unknown; mappackError?: unknown }>({ mappackError: _staffOnly, ...pool }: T) {
  // Rows saved before the column still carry the reason among their rules.
  const { mappackError: _old, ...rules } = (pool.rules ?? {}) as Record<string, unknown>;
  return { ...pool, rules };
}

@Controller('site')
export class SiteMappoolController {
  constructor(
    private readonly reads: PoolReads,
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
    const pool = await this.reads.pool(mappoolId);
    if (!pool || pool.published === false) throw new NotFoundException('Mappool not found');
    const beatmaps = (await this.mappools.listBeatmaps(mappoolId)).beatmaps;
    return respondList(beatmaps as Array<Record<string, unknown>>, query, {
      keys: ['title', 'artist', 'mapper', 'version', 'mods', 'slot'],
    });
  }
}