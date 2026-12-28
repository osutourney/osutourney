import { evaluateEligibilitySchema } from '@osutourney/contracts';
import {
  BadRequestException, Body, Controller, Delete, Get, Inject, Module, NotFoundException, Param, Patch, Post, Put, Query, Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { BillingService } from '@osutourney/billing';
import { RosterError, RosterService, StaffCapability, StaffRole } from '@osutourney/roster';
import type { Database } from '@osutourney/database';
import { createAuditWriter } from '@osutourney/audit';
import { loadEnv } from '@osutourney/config';
import { parseEntityId, QUEUE_NAMES } from '@osutourney/contracts';
import { createQueue, createRedisConnection } from '@osutourney/queue';
import { assertEditionDonorAccess } from '../../billing-gates.js';
import {
  applyEligibilityToPlayerSchema, createEditionSchema,
  createEligibilityPolicySchema, editionIrcConfigInputSchema, editionMatchRulesSchema,
  patchEditionDiscordSetupSchema, patchEditionStructureSchema, patchEditionThemeSchema,
  reorderSitePagesSchema, upsertSitePageSchema,
  updateEditionSchema,
  updateEditionStatusSchema, updateEligibilityPolicySchema,
} from '@osutourney/contracts';
import {
  accountKeyForEdition, applyDiscordSetup, applyEligibilityToPlayer, createEdition,
  createEligibilityPolicy, deleteEdition, deleteEligibilityPolicy,
  deleteSitePage, DrizzleEditionRepository, DrizzleSitePageRepository, evaluateEligibilityForPlayer, evaluateEligibilityPolicy,
  getDiscordSetup, getEditionIrcConfig, getEditionPortal, getEditionViewer, getEligibilityPolicy,
  getSitePageBySlug, getStructure, listEditionsByTournament, listSitePages, reorderSitePages, upsertSitePage, listEligibilityPolicies,
  listVisibleEditionsByTournament, patchDiscordSetup,
  patchEditionIrcConfig, patchEditionMatchRules, patchEditionTheme, patchStructure, recomputeStructure, refreshEditionLifecycle,
  updateEdition, updateEditionStatus,
  updateEligibilityPolicy,
} from '@osutourney/edition';
import { refreshEditionCompetition, createCompetitionStore } from '@osutourney/competition';
import { LadderService } from '@osutourney/ladder';
import { MappoolService } from '@osutourney/mappool';
import { createLogger } from '@osutourney/observability';
import {
  DrizzleDivisionRepository, ensureDefaultDivision, resolveEditionId, resolveTournamentId,
} from '@osutourney/tournament';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { DiscordLinkedGuard } from '../identity/discord-linked.guard.js';
import { IdentityModule } from '../identity/identity.module.js';
import { LadderModule } from '../ladder/ladder.module.js';
import { MappoolModule } from '../mappool/mappool.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { RosterModule } from '../roster/roster.module.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';
import { buildSiteBundle } from './build-site-bundle.js';
import { ScreeningAppealsModule } from '../roster/screening-appeals.module.js';
import { StatsModule } from '../stats/stats.module.js';
import { BBX_FRONTEND_URL, BBX_REDIS, BbxController } from './bbx.controller.js';

type AuthRequest = Request & { userId?: string };

const ircEnv = loadEnv();
const editionLog = createLogger('api:edition', ircEnv.LOG_LEVEL);
const ircAccountQueue = createQueue(QUEUE_NAMES.banchoIrcAccount, ircEnv.REDIS_URL);

@Controller('dashboard')
class EditionController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly billing: BillingService,
    private readonly roster: RosterService,
  ) {}
  private repo() { return new DrizzleEditionRepository(this.dbRead, this.dbWrite); }
  private audit() { return createAuditWriter(this.dbWrite); }
  private async requireEditionId(ref: string | number) {
    const id = await resolveEditionId(this.dbRead, ref);
    if (!id) throw new NotFoundException('Edition not found');
    return id;
  }

  @RequireStaffCapability(StaffCapability.ManageAll)
  // Runs before the capability guard (decorators apply bottom-up), so the missing link is the error shown.
  @UseGuards(DiscordLinkedGuard)
  @Post('editions')
  async create(@Req() request: AuthRequest, @Body() body: unknown) {
    const parsed = createEditionSchema.parse(body);
    const tournamentId = await resolveTournamentId(this.dbRead, parsed.tournament_id);
    if (!tournamentId) throw new NotFoundException('Tournament not found');
    const result = await createEdition(
      this.repo(),
      this.audit(),
      { ...parsed, tournament_id: tournamentId },
      request.userId,
    ) as { edition?: { id?: number }; phase?: unknown };
    const editionId = result?.edition?.id;
    const actorId = request.userId ? requireUserId(request.userId) : null;
    if (editionId != null) {
      // Every edition starts with a default Main division (assignment SoT).
      await ensureDefaultDivision(
        new DrizzleDivisionRepository(this.dbRead, this.dbWrite),
        this.audit(),
        editionId,
        request.userId,
      );
    }
    if (editionId != null && actorId != null) {
      try {
        await this.roster.createStaffMember({
          edition_id: editionId,
          user_id: actorId,
          roles: [StaffRole.Host],
          permissions: [],
          regionCodes: [],
        });
      } catch (error) {
        // Concurrent create or already host — edition itself succeeded.
        if (!(error instanceof RosterError) || error.code !== 'DUPLICATE') throw error;
      }
    }
    return result;
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions')
  async list(@Query('tournamentId') tournamentId: string, @Query() query: Record<string, string>) {
    const resolved = await resolveTournamentId(this.dbRead, tournamentId);
    if (!resolved) throw new NotFoundException('Tournament not found');
    const rows = await listEditionsByTournament(this.repo(), resolved);
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'shortName', 'short_name', 'status', 'gamemode'],
      filter: (row, record) => {
        if (record.teamSize && String(row.teamSize ?? row.team_size ?? '') !== record.teamSize) return false;
        if (record.gamemode && String(row.gamemode ?? '') !== record.gamemode) return false;
        if (record.country) {
          const countries = Array.isArray(row.countries) ? row.countries.map((item) => String(item).toUpperCase()) : [];
          if (!countries.includes(record.country.toUpperCase())) return false;
        }
        if (record.timezone) {
          const settings = row.settings && typeof row.settings === 'object' ? row.settings as { timezone?: unknown } : {};
          const zone = typeof settings.timezone === 'string' && settings.timezone.trim() ? settings.timezone.trim() : 'UTC';
          if (zone !== record.timezone) return false;
        }
        const rank = Number(record.rank);
        if (record.rank && Number.isFinite(rank)) {
          const min = typeof row.minRank === 'number' ? row.minRank : typeof row.min_rank === 'number' ? row.min_rank : null;
          const max = typeof row.maxRank === 'number' ? row.maxRank : typeof row.max_rank === 'number' ? row.max_rank : null;
          if (min != null && rank < min) return false;
          if (max != null && rank > max) return false;
        }
        return true;
      },
      facets: (all) => ({
        teamSizes: [...new Set(all.map((row) => String(row.teamSize ?? row.team_size ?? '')).filter(Boolean))],
        gamemodes: [...new Set(all.map((row) => String(row.gamemode ?? '')).filter(Boolean))],
        countries: [...new Set(all.flatMap((row) => Array.isArray(row.countries) ? row.countries.map((item) => String(item).toUpperCase()) : []))],
      }),
    });
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id')
  async get(@Param('id') id: string, @Query('includeDrafts') includeDrafts?: string) {
    // Dashboard always sees drafts unless explicitly opted out.
    const resolved = await this.requireEditionId(requireEntityId(id));
    const wantDrafts = includeDrafts !== 'false' && includeDrafts !== '0';
    return getEditionViewer(this.repo(), resolved, {
      includeDrafts: wantDrafts,
      canViewDrafts: true,
    });
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('editions/:id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    const input = updateEditionSchema.parse(body);
    const updated = await updateEdition(this.repo(), this.audit(), editionId, input);
    // Tiers and BWS follow the rules. It only writes the players that change.
    if (input.settings) await this.roster.recalculateStats(editionId);
    return updated;
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Delete('editions/:id')
  async delete(@Param('id') id: string) {
    return deleteEdition(this.repo(), this.audit(), await this.requireEditionId(requireEntityId(id)));
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('editions/:id/status')
  async status(@Param('id') id: string, @Body() body: unknown) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    const { status } = updateEditionStatusSchema.parse(body);
    const updated = await updateEditionStatus(this.repo(), this.audit(), editionId, status);
    // Going active starts the rounds with the edition (or by their dates); completing finishes them.
    try {
      await refreshEditionCompetition(createCompetitionStore(this.dbRead), createCompetitionStore(this.dbWrite), this.audit(), editionId);
    } catch (error) {
      editionLog.warn('edition.competition_refresh_failed', { editionId, error: String(error) });
    }
    return updated;
  }
  private sitePages() { return new DrizzleSitePageRepository(this.dbRead, this.dbWrite); }
  private async sitePageScope(id: string) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    const row = await this.repo().get(editionId);
    if (!row) throw new NotFoundException('Edition not found');
    return { tournamentId: Number(row.edition.tournament_id), editionId };
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id/pages')
  async listPages(@Param('id') id: string) {
    return listSitePages(this.sitePages(), await this.sitePageScope(id));
  }
  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Put('editions/:id/pages')
  async upsertPage(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const { page } = upsertSitePageSchema.parse(body);
    return upsertSitePage(this.sitePages(), this.audit(), await this.sitePageScope(id), page, request.userId);
  }
  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Patch('editions/:id/pages/order')
  async reorderPages(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const { ids } = reorderSitePagesSchema.parse(body);
    return reorderSitePages(this.sitePages(), this.audit(), await this.sitePageScope(id), ids, request.userId);
  }
  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Delete('editions/:id/pages/:slug')
  async deletePage(@Param('id') id: string, @Param('slug') slug: string, @Req() request: AuthRequest) {
    const removed = await deleteSitePage(this.sitePages(), this.audit(), await this.sitePageScope(id), slug, request.userId);
    if (!removed) throw new NotFoundException('Page not found');
    return removed;
  }
  /** Saved site theme (the only part left of the legacy portal document). */
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id/portal')
  async getPortal(@Param('id') id: string) {
    return getEditionPortal(this.repo(), await this.requireEditionId(requireEntityId(id)));
  }
  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Patch('editions/:id/theme')
  async patchTheme(@Param('id') id: string, @Body() body: unknown) {
    return patchEditionTheme(
      this.repo(),
      this.audit(),
      await this.requireEditionId(requireEntityId(id)),
      patchEditionThemeSchema.parse(body).theme,
    );
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id/structure')
  async structure(@Param('id') id: string) {
    return getStructure(this.repo(), await this.requireEditionId(requireEntityId(id)));
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('editions/:id/structure')
  async patchStructure(@Param('id') id: string, @Body() body: unknown) {
    return patchStructure(
      this.repo(),
      this.audit(),
      await this.requireEditionId(requireEntityId(id)),
      patchEditionStructureSchema.parse(body).structure,
    );
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('editions/:id/match-rules')
  async patchMatchRules(@Param('id') id: string, @Body() body: unknown) {
    return patchEditionMatchRules(
      this.repo(),
      this.audit(),
      await this.requireEditionId(requireEntityId(id)),
      editionMatchRulesSchema.parse(body) as Record<string, unknown>,
    );
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('editions/:id/structure/recompute')
  async recomputeStructure(@Param('id') id: string) {
    return recomputeStructure(this.repo(), this.audit(), await this.requireEditionId(requireEntityId(id)));
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('editions/:id/lifecycle/refresh')
  async refreshLifecycle(@Param('id') id: string) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    // V1 closes registration into screening here. Assignment and competition
    // start are explicit host actions, so no bracket is generated implicitly.
    return refreshEditionLifecycle(this.repo(), this.audit(), editionId);
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id/irc')
  async getIrc(@Param('id') id: string) {
    return getEditionIrcConfig(this.repo(), await this.requireEditionId(requireEntityId(id)));
  }
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  @Patch('editions/:id/irc')
  async patchIrc(@Param('id') id: string, @Body() body: unknown) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    return patchEditionIrcConfig(
      this.repo(), this.audit(), editionId,
      editionIrcConfigInputSchema.parse(body),
    );
  }
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  @Post('editions/:id/irc/test')
  async testIrc(@Param('id') id: string) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    const accountKey = accountKeyForEdition(editionId);
    const eventId = `irc-test-${editionId}-${Date.now()}`;
    await ircAccountQueue.add(QUEUE_NAMES.banchoIrcAccount, {
      event_id: eventId,
      type: 'test',
      accountKey,
      requestedAt: new Date().toISOString(),
    }, { jobId: eventId, attempts: 1, removeOnComplete: true });
    return { queued: true, event_id: eventId, accountKey };
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id/discord-setup')
  async discordSetup(@Param('id') id: string) {
    return getDiscordSetup(this.repo(), await this.requireEditionId(requireEntityId(id)));
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('editions/:id/discord-setup')
  async patchDiscordSetup(@Param('id') id: string, @Body() body: unknown) {
    return patchDiscordSetup(
      this.repo(),
      this.audit(),
      await this.requireEditionId(requireEntityId(id)),
      patchEditionDiscordSetupSchema.parse(body).setup,
    );
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('editions/:id/discord-setup/apply')
  async applyDiscordSetup(@Param('id') id: string) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    await assertEditionDonorAccess(this.billing, this.dbRead, editionId);
    const result = await applyDiscordSetup(this.repo(), editionId, loadEnv().DISCORD_BOT_TOKEN);
    const errors = Array.isArray(result.output.errors) ? result.output.errors : [];
    if (errors.length) {
      throw new BadRequestException({
        message: 'discord_setup_apply_failed',
        errors,
        output: result.output,
      });
    }
    return result;
  }
  /** V1 has no Phase entity. Legacy clients get an empty read-only list. */
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/phases')
  phases() { return []; }

  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('editions/:editionId/eligibility-policies')
  async createPolicy(@Param('editionId') editionId: string, @Body() body: unknown) {
    const resolved = await this.requireEditionId(requireEntityId(editionId));
    return createEligibilityPolicy(
      this.repo(),
      this.audit(),
      createEligibilityPolicySchema.parse({ ...(body as object), edition_id: resolved }),
    );
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/eligibility-policies')
  async listPolicies(@Param('editionId') editionId: string) {
    return listEligibilityPolicies(this.repo(), await this.requireEditionId(requireEntityId(editionId)));
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('eligibility-policies/:id')
  getPolicy(@Param('id') id: string) { return getEligibilityPolicy(this.repo(), requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('eligibility-policies/:id')
  updatePolicy(@Param('id') id: string, @Body() body: unknown) {
    return updateEligibilityPolicy(this.repo(), this.audit(), requireEntityId(id), updateEligibilityPolicySchema.parse(body));
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Delete('eligibility-policies/:id')
  deletePolicy(@Param('id') id: string) { return deleteEligibilityPolicy(this.repo(), this.audit(), requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Post('eligibility-policies/:id/evaluate')
  evaluatePolicy(
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { player_id, ...subject } = evaluateEligibilitySchema.parse(body ?? {});
    if (player_id) return evaluateEligibilityForPlayer(this.repo(), requireEntityId(id), player_id);
    return evaluateEligibilityPolicy(this.repo(), requireEntityId(id), subject);
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('eligibility-policies/:id/apply-to-player')
  applyToPlayer(@Param('id') id: string, @Body() body: unknown) {
    const input = applyEligibilityToPlayerSchema.parse(body);
    return applyEligibilityToPlayer(this.repo(), this.audit(), requireEntityId(id), input.player_id);
  }
}

@Controller('site')
class SiteEditionController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly roster: RosterService,
    private readonly mappools: MappoolService,
    private readonly ladder: LadderService,
  ) {}
  private repo() { return new DrizzleEditionRepository(this.dbRead, this.dbWrite); }

  @Get('editions')
  async list(
    @Query('tournamentId') tournamentId: string,
    @Query() query: Record<string, string> = {},
  ) {
    // Drafts stay private on the public site; staff preview uses the dashboard endpoint.
    const resolved = await resolveTournamentId(this.dbRead, tournamentId);
    if (!resolved) throw new NotFoundException('Tournament not found');
    const rows = await listVisibleEditionsByTournament(this.repo(), resolved, {
      includeDrafts: false,
      canViewDrafts: false,
    });
    return respondList(rows as Array<Record<string, unknown>>, query, { keys: ['name', 'status', 'gamemode'] });
  }

  private sitePages() { return new DrizzleSitePageRepository(this.dbRead, this.dbWrite); }
  private async publicPageScope(id: string) {
    const editionId = await resolveEditionId(this.dbRead, requireEntityId(id));
    if (!editionId) throw new NotFoundException('Edition not found');
    const row = await this.repo().get(editionId);
    if (!row) throw new NotFoundException('Edition not found');
    return { tournamentId: Number(row.edition.tournament_id), editionId };
  }
  /** Published BBCode pages: custom pages and view overrides (the nav and static views read this). */
  @Get('editions/:id/pages')
  async pages(@Param('id') id: string) {
    return listSitePages(this.sitePages(), await this.publicPageScope(id), { publishedOnly: true });
  }
  @Get('editions/:id/pages/:slug')
  async page(@Param('id') id: string, @Param('slug') slug: string) {
    const page = await getSitePageBySlug(this.sitePages(), await this.publicPageScope(id), slug, { publishedOnly: true });
    if (!page) throw new NotFoundException('Page not found');
    return page;
  }

  @Get('editions/:id/site-bundle')
  async siteBundle(
    @Param('id') id: string,
    @Query('sources') sources?: string,
    @Query('divisionId') divisionId?: string,
  ) {
    const resolved = await resolveEditionId(this.dbRead, requireEntityId(id));
    if (!resolved) throw new NotFoundException('Edition not found');
    return buildSiteBundle(
      {
        dbRead: this.dbRead,
        dbWrite: this.dbWrite,
        roster: this.roster,
        mappools: this.mappools,
        ladder: this.ladder,
      },
      resolved,
      {
        sourcesRaw: sources,
        divisionId: parseEntityId(divisionId) ?? undefined,
      },
    );
  }

  @Get('editions/:id')
  async get(
    @Param('id') id: string,
  ) {
    const resolved = await resolveEditionId(this.dbRead, requireEntityId(id));
    if (!resolved) throw new NotFoundException('Edition not found');
    return getEditionViewer(this.repo(), resolved, {
      includeDrafts: false,
      canViewDrafts: false,
    });
  }
}

const bbxCacheLogger = createLogger('api.bbx');

@Module({
  imports: [IdentityModule, RosterModule, PlatformModule, MappoolModule, LadderModule, StatsModule, ScreeningAppealsModule],
  controllers: [EditionController, SiteEditionController, BbxController],
  providers: [
    {
      // Cache only: fail fast so a Redis outage never holds a request.
      provide: BBX_REDIS,
      useFactory: () => {
        const redis = createRedisConnection(loadEnv().REDIS_URL, {
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          commandTimeout: 500,
        });
        redis.on('error', (error: Error) => bbxCacheLogger.debug('bbx.cache.redis_error', { error: error.message }));
        return redis;
      },
    },
    { provide: BBX_FRONTEND_URL, useFactory: () => loadEnv().FRONTEND_URL },
  ],
})
export class EditionModule {}
