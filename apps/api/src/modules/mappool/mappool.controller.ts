import {
  BadRequestException, Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, Req, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { BillingService } from '@osutourney/billing';
import {
  createBeatmapSchema,
  createMappoolSchema,
  patchBeatmapFmRulesSchema,
  patchMappoolFmRulesSchema,
  setMappoolVisibilitySchema,
  updateBeatmapSchema,
  updateMappoolSchema,
  withFmRules,
} from '@osutourney/contracts';
import type { Database } from '@osutourney/database';
import { InvalidPoolerError, MappoolService } from '@osutourney/mappool';
import { StaffCapability } from '@osutourney/roster';
import { assertEditionDonorAccess } from '../../billing-gates.js';
import { DB_READ } from '../data.module.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

type AuthRequest = Request & { userId?: string };

@Controller('mappools')
export class MappoolController {
  constructor(
    private readonly service: MappoolService,
    private readonly billing: BillingService,
    @Inject(DB_READ) private readonly dbRead: Database,
  ) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get() async list(@Query('edition_id') edition_id: string, @Query() query: Record<string, string>) {
    const rows = await this.service.list(requireEntityId(edition_id));
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'visibility'],
      filter: (row, record) => {
        if (!record.visibility) return true;
        const published = row.published === true || row.visibility === 'published';
        if (record.visibility === 'published') return published;
        if (record.visibility === 'hidden' || record.visibility === 'draft') return !published;
        return String(row.visibility ?? '') === record.visibility;
      },
    });
  }
  /** osu! metadata lookup used by the beatmap form's Fetch button (no edition ownership). */
  @UseGuards(JwtAuthGuard)
  @Get('osu/beatmaps/:id')
  lookupOsuBeatmap(@Param('id') id: string) {
    const beatmapId = Number(id);
    if (!Number.isInteger(beatmapId) || beatmapId <= 0) {
      throw new BadRequestException('Invalid osu! beatmap id');
    }
    return this.service.lookupOsuBeatmap(beatmapId);
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get(':id/beatmaps')
  async listBeatmaps(@Param('id') id: string, @Query() query: Record<string, string>) {
    const beatmaps = (await this.service.listBeatmaps(requireEntityId(id))).beatmaps;
    return respondList(beatmaps as Array<Record<string, unknown>>, query, {
      keys: ['title', 'artist', 'mapper', 'version', 'mods', 'slot'],
      filter: (row, record) => {
        if (record.mods && !String(row.slot ?? '').toUpperCase().startsWith(record.mods.toUpperCase())) return false;
        if (record.artist && String(row.artist ?? '') !== record.artist) return false;
        if (record.mapper && String(row.mapper ?? '') !== record.mapper) return false;
        return true;
      },
      facets: (all) => ({
        mods: [...new Set(all.map((row) => String(row.slot ?? '').replace(/[0-9].*$/, '')).filter(Boolean))].sort(),
        artists: [...new Set(all.map((row) => String(row.artist ?? '')).filter(Boolean))].sort(),
        mappers: [...new Set(all.map((row) => String(row.mapper ?? '')).filter(Boolean))].sort(),
      }),
    });
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get(':id') get(@Param('id') id: string) { return this.service.get(requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post() create(@Body() body: unknown) { return this.service.create(createMappoolSchema.parse(body)); }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Patch(':id') update(@Param('id') id: string, @Body() body: unknown) {
    return this.service.update(requireEntityId(id), updateMappoolSchema.parse(body));
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Delete(':id') remove(@Param('id') id: string) { return this.service.remove(requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Patch(':id/visibility') visibility(@Param('id') id: string, @Body() body: unknown) {
    return this.service.setVisibility(requireEntityId(id), setMappoolVisibilitySchema.parse(body).published);
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post(':id/beatmaps') addBeatmap(@Param('id') mappool_id: string, @Req() request: AuthRequest, @Body() body: unknown) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    const actorId = requireUserId(request.userId);
    // The person adding the map is the pooler; clients cannot spoof credit.
    return withPoolerErrors(() => this.service.addBeatmap(createBeatmapSchema.parse({
      ...asObject(body),
      mappool_id,
      pooler_id: actorId,
    })));
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Patch('beatmaps/:id') updateBeatmap(@Param('id') id: string, @Body() body: unknown) {
    return withPoolerErrors(() => this.service.updateBeatmap(requireEntityId(id), updateBeatmapSchema.parse(body)));
  }
  /** Typed PATCH for `metadata.fmRules` (FM gate). */
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Patch('beatmaps/:id/fm-rules')
  async patchFmRules(@Param('id') id: string, @Body() body: unknown) {
    const { fmRules } = patchBeatmapFmRulesSchema.parse(body);
    const current = await this.service.getBeatmap(requireEntityId(id));
    const metadata = withFmRules(current?.metadata, fmRules);
    return this.service.updateBeatmap(requireEntityId(id), { metadata });
  }
  /** Mappool-level Free Mod rules (`rules.fmRules`); null inherits from the edition. */
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Patch(':id/fm-rules')
  async patchMappoolFmRules(@Param('id') id: string, @Body() body: unknown) {
    const { fmRules } = patchMappoolFmRulesSchema.parse(body);
    const pool = await this.service.get(requireEntityId(id));
    return this.service.update(requireEntityId(id), { rules: withFmRules(pool.rules, fmRules) });
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Delete('beatmaps/:id') removeBeatmap(@Param('id') id: string) { return this.service.removeBeatmap(requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post(':id/generate-pack')
  async generatePack(@Param('id') id: string) {
    const mappoolId = requireEntityId(id);
    const pool = await this.service.get(mappoolId);
    const editionId = Number((pool as Record<string, unknown> | undefined)?.edition_id);
    if (Number.isFinite(editionId) && editionId > 0) {
      await assertEditionDonorAccess(this.billing, this.dbRead, editionId);
    }
    return this.service.enqueueGeneratePack(mappoolId);
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

/** An invalid pooler is the caller's mistake (400), not a server failure. */
async function withPoolerErrors<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof InvalidPoolerError) throw new BadRequestException(error.message);
    throw error;
  }
}
