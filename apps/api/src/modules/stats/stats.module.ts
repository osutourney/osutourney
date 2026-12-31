import { seedBreakdownReader } from '@osutourney/wiring';
import {
  Controller, Get, Inject, Module, NotFoundException, Param, Query, Req, Res, UseGuards,
} from '@nestjs/common';
import { exportFormatSchema, exportStatsKindSchema } from '@osutourney/contracts';
import type { Database } from '@osutourney/database';
import {
  EditionResolverService,
  StaffCapability,
  StaffPermissionService,
} from '@osutourney/roster';
import {
  exportEditionPlayers, exportEditionSeeds, exportEditionStats, exportEditionTeams, exportStreamingMatch, exportStreamingSetup,
  SiteStatsVisibilityError, StatsService,
} from '@osutourney/stats';
import type { Request, Response } from 'express';
import { DB_READ } from '../data.module.js';
import { OptionalJwtAuthGuard } from '../identity/identity.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { viewerHasCapability } from '../roster/viewer-capability.js';
import { RosterModule } from '../roster/roster.module.js';
import { requireEntityId } from '../../entity-id.js';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';

type AuthRequest = Request & { userId?: string };

function viewerHasManageAll(
  permissions: StaffPermissionService,
  editions: EditionResolverService,
  guildAdmin: GuildAdminAccessService,
  editionId: number,
  userId?: string,
): Promise<boolean> {
  return viewerHasCapability({ permissions, editions, guildAdmin }, editionId, userId, StaffCapability.ManageAll);
}

function optionalRoundId(round?: string): number | undefined {
  if (round == null || round === '') return undefined;
  return requireEntityId(round);
}

function rethrowSiteVisibility(error: unknown): never {
  if (error instanceof SiteStatsVisibilityError) {
    throw new NotFoundException(error.message);
  }
  throw error;
}

@Controller('site/stats')
@UseGuards(OptionalJwtAuthGuard)
class SiteStatsController {
  constructor(
    private readonly stats: StatsService,
    private readonly permissions: StaffPermissionService,
    private readonly editions: EditionResolverService,
    private readonly guildAdmin: GuildAdminAccessService,
  ) {}

  private async manageAll(editionId: number, request: AuthRequest) {
    return viewerHasManageAll(
      this.permissions, this.editions, this.guildAdmin, editionId, request.userId,
    );
  }

  @Get('editions/:editionId/rounds')
  async rounds(@Param('editionId') editionId: string, @Req() request: AuthRequest) {
    const id = requireEntityId(editionId);
    const manageAll = await this.manageAll(id, request);
    return this.stats.siteRoundStatsMeta(id, manageAll);
  }

  /** Stats page view REST: overview + leaderboard + picks + mvp in one round-trip. */
  @Get('editions/:editionId/stats-bundle')
  async statsBundle(
    @Param('editionId') editionId: string,
    @Query('round') round: string | undefined,
    @Req() request: AuthRequest,
  ) {
    const id = requireEntityId(editionId);
    const manageAll = await this.manageAll(id, request);
    const roundId = optionalRoundId(round);
    try {
      const [rounds, overview, leaderboard, picks, mvp] = await Promise.all([
        this.stats.siteRoundStatsMeta(id, manageAll),
        this.stats.siteEditionOverview(id, manageAll, roundId),
        this.stats.siteEditionLeaderboard(id, manageAll, roundId),
        this.stats.siteEditionMappoolPickCounts(id, manageAll, roundId),
        this.stats.siteEditionMvp(id, manageAll, roundId),
      ]);
      return {
        edition_id: id,
        round_id: roundId ?? null,
        rounds,
        overview,
        leaderboard,
        picks,
        mvp,
      };
    } catch (error) {
      rethrowSiteVisibility(error);
    }
  }

  @Get('editions/:editionId/overview')
  async overview(
    @Param('editionId') editionId: string,
    @Query('round') round: string | undefined,
    @Req() request: AuthRequest,
  ) {
    const id = requireEntityId(editionId);
    try {
      return await this.stats.siteEditionOverview(
        id, await this.manageAll(id, request), optionalRoundId(round),
      );
    } catch (error) {
      rethrowSiteVisibility(error);
    }
  }

  @Get('editions/:editionId/leaderboard')
  async leaderboard(
    @Param('editionId') editionId: string,
    @Query('round') round: string | undefined,
    @Req() request: AuthRequest,
  ) {
    const id = requireEntityId(editionId);
    try {
      return await this.stats.siteEditionLeaderboard(
        id, await this.manageAll(id, request), optionalRoundId(round),
      );
    } catch (error) {
      rethrowSiteVisibility(error);
    }
  }

  @Get('editions/:editionId/score-stats')
  async scoreStats(
    @Param('editionId') editionId: string,
    @Query('round') round: string | undefined,
    @Req() request: AuthRequest,
  ) {
    const id = requireEntityId(editionId);
    try {
      return await this.stats.siteScoreStats(
        id, await this.manageAll(id, request), optionalRoundId(round),
      );
    } catch (error) {
      rethrowSiteVisibility(error);
    }
  }

  @Get('editions/:editionId/mvp')
  async mvp(
    @Param('editionId') editionId: string,
    @Query('round') round: string | undefined,
    @Req() request: AuthRequest,
  ) {
    const id = requireEntityId(editionId);
    try {
      return await this.stats.siteEditionMvp(
        id, await this.manageAll(id, request), optionalRoundId(round),
      );
    } catch (error) {
      rethrowSiteVisibility(error);
    }
  }

  @Get('h2h')
  h2h(@Query('teamA') teamA: string, @Query('teamB') teamB: string) {
    return this.stats.siteH2h(requireEntityId(teamA), requireEntityId(teamB));
  }

  @Get('mappools/:mappoolId/picks')
  mappoolPicks(@Param('mappoolId') mappoolId: string) {
    return this.stats.mappoolPickCounts(requireEntityId(mappoolId));
  }

  @Get('editions/:editionId/mappool-picks')
  async editionPicks(
    @Param('editionId') editionId: string,
    @Query('round') round: string | undefined,
    @Req() request: AuthRequest,
  ) {
    const id = requireEntityId(editionId);
    try {
      return await this.stats.siteEditionMappoolPickCounts(
        id, await this.manageAll(id, request), optionalRoundId(round),
      );
    } catch (error) {
      rethrowSiteVisibility(error);
    }
  }
}

@Controller('dashboard/stats')
class DashboardStatsController {
  constructor(private readonly stats: StatsService) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/registrations')
  registrations(@Param('editionId') editionId: string) {
    return this.stats.playerRegistrationCounts(requireEntityId(editionId));
  }

  @Get('editions/:editionId/qualifier-seeds')
  @RequireStaffCapability(StaffCapability.ManageAll)
  qualifierSeeds(
    @Param('editionId') editionId: string,
    @Query('roundId') roundId?: string,
  ) {
    return this.stats.editionQualifierSeeds(
      requireEntityId(editionId),
      roundId ? requireEntityId(roundId) : undefined,
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/team-records')
  teamRecords(@Param('editionId') editionId: string) {
    return this.stats.teamRecords(requireEntityId(editionId));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/score-stats')
  scoreStats(@Param('editionId') editionId: string, @Query('roundId') roundId?: string) {
    return this.stats.scoreStats(requireEntityId(editionId), roundId ? requireEntityId(roundId) : undefined);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/mvp')
  mvp(@Param('editionId') editionId: string, @Query('roundId') roundId?: string) {
    // Staff dashboard: manageAll-equivalent preview for all rounds.
    return this.stats.siteEditionMvp(
      requireEntityId(editionId),
      true,
      roundId ? requireEntityId(roundId) : undefined,
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/draft-stats')
  draftStats(@Param('editionId') editionId: string) {
    return this.stats.draftStats(requireEntityId(editionId));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/star-summaries')
  starSummaries(@Param('editionId') editionId: string) {
    return this.stats.mappoolStarSummaries(requireEntityId(editionId));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('mappools/:mappoolId/picks')
  mappoolPicks(@Param('mappoolId') mappoolId: string) {
    return this.stats.mappoolPickCounts(requireEntityId(mappoolId), true);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/mappool-picks')
  editionPicks(@Param('editionId') editionId: string) {
    return this.stats.editionMappoolPickCounts(requireEntityId(editionId), true);
  }
}

@Controller('dashboard/editions/:editionId/export')
class EditionExportController {
  constructor(@Inject(DB_READ) private readonly dbRead: Database) {}

  private async send(
    res: Response,
    editionId: string | number,
    format: string | undefined,
    payload: string | Record<string, unknown>,
    filename: string,
  ) {
    const fmt = exportFormatSchema.parse(format ?? 'csv');
    if (fmt === 'json' || typeof payload !== 'string') {
      res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/\.csv$/, '.json')}"`);
      return res.json(payload);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(payload);
  }

  @Get('players')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  async players(
    @Param('editionId') editionId: string,
    @Query('format') format: string | undefined,
    @Res() res: Response,
  ) {
    const fmt = exportFormatSchema.parse(format ?? 'csv');
    const payload = await exportEditionPlayers(this.dbRead, requireEntityId(editionId), fmt);
    return this.send(res, editionId, format, payload, `edition-${editionId}-players.csv`);
  }

  @Get('teams')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  async teams(
    @Param('editionId') editionId: string,
    @Query('format') format: string | undefined,
    @Res() res: Response,
  ) {
    const fmt = exportFormatSchema.parse(format ?? 'csv');
    const payload = await exportEditionTeams(this.dbRead, requireEntityId(editionId), fmt);
    return this.send(res, editionId, format, payload, `edition-${editionId}-teams.csv`);
  }

  /** Teams, players and stages of a division, in the format the streaming client imports. */
  @Get('divisions/:divisionId/streaming')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  async streamingSetup(
    @Param('editionId') editionId: string,
    @Param('divisionId') divisionId: string,
    @Res() res: Response,
  ) {
    const { fileName, setup } = await exportStreamingSetup(
      this.dbRead, requireEntityId(editionId), requireEntityId(divisionId, 'Division'),
    );
    return this.send(res, editionId, 'json', { ...setup }, fileName);
  }

  /** Setup and one match, in the format the streaming client imports. */
  @Get('matches/:matchId/streaming')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  async streaming(
    @Param('editionId') editionId: string,
    @Param('matchId') matchId: string,
    @Res() res: Response,
  ) {
    const id = requireEntityId(matchId, 'Match');
    const payload = await exportStreamingMatch(this.dbRead, requireEntityId(editionId), id);
    return this.send(res, editionId, 'json', { ...payload }, `match-${id}-streaming.json`);
  }

  /** Seeds of the teams with their scores per map; `round_id` narrows it to one qualifier round. */
  @Get('seeds')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  async seeds(
    @Param('editionId') editionId: string,
    @Query('format') format: string | undefined,
    @Query('round_id') round_id: string | undefined,
    @Res() res: Response,
  ) {
    const fmt = exportFormatSchema.parse(format ?? 'csv');
    const payload = await exportEditionSeeds(
      seedBreakdownReader(this.dbRead), requireEntityId(editionId), fmt, round_id ? requireEntityId(round_id, 'Round') : undefined,
    );
    return this.send(res, editionId, format, payload, `edition-${editionId}-seeds.csv`);
  }

  @Get('stats')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  async stats(
    @Param('editionId') editionId: string,
    @Query('format') format: string | undefined,
    @Query('kind') kind: string | undefined,
    @Res() res: Response,
  ) {
    const fmt = exportFormatSchema.parse(format ?? 'csv');
    const statsKind = exportStatsKindSchema.parse(kind ?? 'players');
    const payload = await exportEditionStats(this.dbRead, requireEntityId(editionId), statsKind, fmt);
    return this.send(res, editionId, format, payload, `edition-${editionId}-stats-${statsKind}.csv`);
  }
}

@Module({
  imports: [RosterModule, IdentityModule],
  controllers: [SiteStatsController, DashboardStatsController, EditionExportController],
  providers: [{
    provide: StatsService,
    inject: [DB_READ],
    useFactory: (db: Database) => new StatsService(db),
  }],
  exports: [StatsService],
})
export class StatsModule {}
