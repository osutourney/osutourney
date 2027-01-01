import { loadApiEnv } from '@osutourney/config';
import { signPackLink } from './pack-link.js';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Put,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards, Inject
} from '@nestjs/common';
import type { Request } from 'express';
import {
  addBeatmapSchema,
  selectSuggestionSchema,
  suggestBeatmapSchema,
  slotTakeoverSchema,
  createMappoolSchema,
  patchBeatmapFmRulesSchema,
  patchMappoolFmRulesSchema,
  setMappoolVisibilitySchema,
  updateBeatmapSchema,
  updateMappoolSchema,
  mappoolLinksSchema,
} from '@osutourney/contracts/features';
import { withFmRules } from '@osutourney/rules/fm-rules-inheritance';
import { CommunityService } from '@osutourney/community';
import { MappoolService } from '@osutourney/mappool';
import { StaffCapability, StaffPermissionService } from '@osutourney/roster';
import { PoolReads } from './pool-reads.js';
import { poolView, visibleMaps } from './pool-visibility.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

type AuthRequest = Request & { userId?: string };

@Controller('mappools')
export class MappoolController {
  constructor(
    private readonly service: MappoolService,
    private readonly community: CommunityService,
    private readonly permissions: StaffPermissionService,
    private readonly reads: PoolReads,
  ) {}

  /** The rows of a pool that the caller may see (see `poolView`). */
  private async seenBy<T extends Record<string, unknown>>(request: AuthRequest, mappoolId: number, rows: T[]) {
    const userId = request.userId ? requireUserId(request.userId) : null;
    const editionId = await this.service.editionOfPool(mappoolId);
    if (userId == null || editionId == null) return rows;
    const [access, pool] = await Promise.all([
      this.permissions.getAccess(editionId, userId), this.service.get(mappoolId),
    ]);
    const state = asObject(pool);
    const view = poolView(access, state.published === true || state.visibility === 'published');
    if (view !== 'own') return visibleMaps(rows, view, null);
    return visibleMaps(rows, view, await this.reads.osuName(userId));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get() async list(@Query('edition_id') edition_id: string, @Query() query: Record<string, string>) {
    const pools = await this.service.list(requireEntityId(edition_id));
    const reviews = await this.community.ratings('mappool_review', pools.map((pool) => String(pool.id)));
    const rows = pools.map((pool) => ({ ...pool, rating: reviews.get(String(pool.id)) }));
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
  async listBeatmaps(@Param('id') id: string, @Query() query: Record<string, string>, @Req() request: AuthRequest) {
    const poolId = requireEntityId(id);
    const beatmaps = (await this.service.listBeatmaps(poolId)).beatmaps as Array<Record<string, unknown>>;
    return respondList(await this.seenBy(request, poolId, beatmaps), query, {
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
  /** Stars of each map of the pool, proposed or selected, by osu! beatmap id: average and by whom. */
  @RequireStaffCapability(StaffCapability.ViewHiddenMappools)
  @Get(':id/map-ratings')
  async mapRatings(@Param('id') id: string, @Req() request: AuthRequest) {
    const poolId = requireEntityId(id);
    const [selected, proposed] = await Promise.all([
      this.service.listBeatmaps(poolId), this.service.suggestions.list(poolId),
    ]);
    const seen = await this.seenBy(request, poolId, [...selected.beatmaps, ...proposed] as Array<Record<string, unknown>>);
    const maps = [...new Set(seen.map((row) => String(row.osuBeatmapId)))];
    const keys = maps.map((map) => `${poolId}:${map}`);
    const [ratings, reviewers] = await Promise.all([
      this.community.ratings('pool_map', keys), this.community.reviewers('pool_map', keys),
    ]);
    return Object.fromEntries(maps.map((map) => {
      const key = `${poolId}:${map}`;
      return [map, { ...ratings.get(key)!, reviewers: reviewers.get(key)! }];
    }));
  }
  /** Proposed maps, newest first, with their votes. */
  @RequireStaffCapability(StaffCapability.ViewHiddenMappools)
  @Get(':id/suggestions')
  async suggestions(@Param('id') id: string, @Req() request: AuthRequest) {
    const poolId = requireEntityId(id);
    const all = await this.service.suggestions.list(poolId);
    const rows = await this.seenBy(request, poolId, all as Array<typeof all[number] & Record<string, unknown>>);
    const votes = await this.community.summaries(
      'suggestion', rows.map((row) => String(row.id)), requireUserId(request.userId ?? ''),
    );
    return rows.map((row) => ({ ...row, votes: votes.get(String(row.id)) }));
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post(':id/suggestions')
  suggest(@Param('id') id: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.suggestions.add(
      requireEntityId(id), suggestBeatmapSchema.parse(body), requireUserId(request.userId ?? ''),
    );
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Delete(':id/suggestions/:suggestionId')
  removeSuggestion(@Param('id') id: string, @Param('suggestionId') suggestionId: string) {
    return this.service.suggestions.remove(requireEntityId(id), requireEntityId(suggestionId, 'Suggestion'));
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post(':id/suggestions/:suggestionId/select')
  selectSuggestion(@Param('id') id: string, @Param('suggestionId') suggestionId: string, @Body() body: unknown) {
    return this.service.suggestions.select(
      requireEntityId(id), requireEntityId(suggestionId, 'Suggestion'), selectSuggestionSchema.parse(body ?? {}),
    );
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get(':id') get(@Param('id') id: string, @Req() request: AuthRequest) {
    const poolId = requireEntityId(id);
    return this.service.get(poolId, (beatmaps) => this.seenBy(request, poolId, beatmaps));
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post() create(@Body() body: unknown) { return this.service.create(createMappoolSchema.parse(body)); }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Patch(':id') update(@Param('id') id: string, @Body() body: unknown) {
    return this.service.update(requireEntityId(id), updateMappoolSchema.parse(body));
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Delete(':id') remove(@Param('id') id: string) { return this.service.remove(requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Put(':id/links') links(@Param('id') id: string, @Body() body: unknown) {
    return this.service.setLinks(requireEntityId(id), mappoolLinksSchema.parse(body));
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Patch(':id/visibility') visibility(@Param('id') id: string, @Body() body: unknown) {
    return this.service.setVisibility(requireEntityId(id), setMappoolVisibilitySchema.parse(body).published);
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post(':id/beatmaps') addBeatmap(@Param('id') mappool_id: string, @Req() request: AuthRequest, @Body() body: unknown) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    const actorId = requireUserId(request.userId);
    // The person adding the map is the pooler; clients cannot spoof credit.
    return this.service.addBeatmap(addBeatmapSchema.parse({
      ...asObject(body),
      mappool_id,
      pooler_id: actorId,
    }));
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Patch('beatmaps/:id') updateBeatmap(@Param('id') id: string, @Body() body: unknown) {
    return this.service.updateBeatmap(requireEntityId(id), updateBeatmapSchema.parse(body));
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
  @Delete('beatmaps/:id') removeBeatmap(@Param('id') id: string, @Query('reason') reason?: string) {
    return this.service.removeBeatmap(requireEntityId(id), slotTakeoverSchema.shape.reason.parse(reason));
  }
  @RequireStaffCapability(StaffCapability.ViewHiddenMappools)
  @Post(':id/pack-link')
  packLink(@Param('id') id: string) {
    const mappoolId = requireEntityId(id);
    const env = loadApiEnv();
    const token = signPackLink(mappoolId, env.JWT_SECRET);
    return { url: `${env.API_PUBLIC_URL.replace(/\/$/, '')}/site/mappools/${mappoolId}/pack?token=${token}` };
  }
  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post(':id/generate-pack')
  async generatePack(@Param('id') id: string) {
    const mappoolId = requireEntityId(id);
    return this.service.enqueueGeneratePack(mappoolId);
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

