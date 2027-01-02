import { saveMessageTemplateSchema, testMessageSchema, type TestMessageDto } from '@osutourney/contracts/message-templates';
import { CompetitionObserver } from '../competition/competition-observer.js';
import { editionRepository } from './edition-repository.js';
import { BbxData } from './bbx-data.js';
import { evaluateEligibilitySchema } from '@osutourney/contracts/api-inputs';
import { createEditionWithDefaults } from './create-edition-with-defaults.js';
import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Inject, Module, NotFoundException, Param, Patch, Post, Put, Query, Req,
  UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { EditionGates } from '../platform/edition-gates.js';
import { RosterService, StaffCapability, listDivisionTeams, listEditionEntrants, ruleChangeImpact } from '@osutourney/roster';
import type { Database } from '@osutourney/database';
import { createAuditWriter, recordOutboxEvent } from '@osutourney/audit';
import { loadApiEnv } from '@osutourney/config';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { parseEntityId } from '@osutourney/contracts/ids';
import { createQueue, createRedisConnection } from '@osutourney/queue';
import { editionIrcConfigInputSchema } from '@osutourney/contracts/bancho-irc';
import { editionMatchRulesSchema } from '@osutourney/contracts/competition';
import {
  applyEligibilityToPlayerSchema,
  createEditionSchema,
  createEligibilityPolicySchema,
  patchEditionDiscordSetupSchema,
  patchEditionStructureSchema,
  patchEditionThemeSchema,
  editionRuleChangeSchema, updateEditionSchema,
  updateEditionStatusSchema,
  updateEligibilityPolicySchema,
} from '@osutourney/contracts/dashboard';
import { reorderSitePagesSchema, upsertSitePageSchema } from '@osutourney/contracts/site-pages';
import {
  accountKeyForEdition, applyDiscordSetup, createDiscordProvisioner, applyEligibilityToPlayer, 
  createEligibilityPolicy, deleteEdition, deleteEligibilityPolicy,
  deleteSitePage, createSitePageRepository, evaluateEligibilityForPlayer, evaluateEligibilityPolicy,
  getDiscordSetup,
  getMessageTemplates,
  saveMessageTemplate,
  requestTestMessage, getEditionIrcConfig, getEditionPortal, getEditionViewer, getEligibilityPolicy,
  getSitePageBySlug, getStructure, listEditionsByTournament, listSitePages, reorderSitePages, upsertSitePage, listEligibilityPolicies,
  listVisibleEditionsByTournament, patchDiscordSetup,
  patchEditionIrcConfig, patchEditionMatchRules, patchEditionTheme, patchStructure, recomputeStructure, refreshEditionLifecycle,
  updateEdition, updateEditionStatus,
  updateEligibilityPolicy,
} from '@osutourney/edition';
import { LadderService } from '@osutourney/ladder';
import { MappoolService } from '@osutourney/mappool';
import { createLogger } from '@osutourney/observability';
import {
  resolveEditionId, resolveTournamentId, divisionRuleImpact, readDivision, storedPp } from '@osutourney/tournament';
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
import { rankFilterMatches } from '@osutourney/rules/rank-filter';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

type AuthRequest = Request & { userId?: string };

/** The first value that is a number: rows come in camelCase or snake_case. */
const firstNumber = (...values: unknown[]) => values.find((value): value is number => typeof value === 'number') ?? null;

const ircEnv = loadApiEnv();
const ircAccountQueue = createQueue(QUEUE_NAMES.banchoIrcAccount, ircEnv.REDIS_URL);
const setupLocks = createRedisConnection(ircEnv.REDIS_URL, { lazyConnect: true });

const discordProvisioner = () => {
  const token = loadApiEnv().DISCORD_BOT_TOKEN;
  return token ? createDiscordProvisioner(token) : null;
};

/** Two applies of one edition at once would each create every channel. */
async function oneApplyAtATime<T>(editionId: number, work: () => Promise<T>): Promise<T> {
  const key = `discord-setup:${editionId}`;
  if (await setupLocks.set(key, '1', 'PX', 10 * 60_000, 'NX') !== 'OK') {
    throw new ConflictException('discord_setup_apply_running');
  }
  try {
    return await work();
  } finally {
    await setupLocks.del(key);
  }
}

@Controller('dashboard')
class EditionController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly gates: EditionGates,
    private readonly roster: RosterService,
  ) {}
  private repo() { return editionRepository(this.dbRead, this.dbWrite); }
  private audit() { return createAuditWriter(this.dbWrite); }
  private observer() { return new CompetitionObserver(this.dbRead, this.dbWrite); }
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
    const actorId = request.userId ? requireUserId(request.userId) : null;
    return createEditionWithDefaults(
      { dbRead: this.dbRead, dbWrite: this.dbWrite, roster: this.roster, audit: this.audit() },
      { ...parsed, tournament_id: tournamentId },
      actorId == null ? undefined : { id: actorId, auditId: request.userId! },
    );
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
          const settings = readEditionSettings(row.settings);
          const zone = typeof settings.timezone === 'string' && settings.timezone.trim() ? settings.timezone.trim() : 'UTC';
          if (zone !== record.timezone) return false;
        }
        const min = firstNumber(row.minRank, row.min_rank);
        const max = firstNumber(row.maxRank, row.max_rank);
        return rankFilterMatches(record.rank, min, max);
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
  @Post('editions/:id/rules-impact')
  async rulesImpact(@Param('id') id: string, @Body() body: unknown) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    const { division_id, ...change } = editionRuleChangeSchema.parse(body);
    const edition = await getEditionViewer(this.repo(), editionId, { includeDrafts: true, canViewDrafts: true });
    const entrants = await listEditionEntrants(this.dbRead, editionId);
    if (division_id == null) return ruleChangeImpact(edition, change, entrants);
    const division = await readDivision(this.dbRead, division_id);
    if (Number(division?.edition_id) !== Number(editionId)) throw new NotFoundException('Division not found');
    const defaults = readEditionSettings(edition.settings).eligibility ?? {};
    const rules = {
      minRank: change.minRank, maxRank: change.maxRank, maxPerformance: change.maxPerformance, countries: change.countries,
    };
    const count = (entries: Parameters<typeof divisionRuleImpact>[3]) => divisionRuleImpact(
      { ...division, eligibility_rules: division!.eligibilityRules } as never, defaults, rules, entries,
    );
    const players = entrants.filter((row) => row.division_id === division_id)
      .map((row) => ({ rank: row.rank, performance: storedPp(row.profile), country: row.country }));
    const teams = (await listDivisionTeams(this.dbRead, division_id)).map((row) => ({
      rank: row.averageRank,
      performance: storedPp(row.settings),
      country: Array.isArray(row.countries) ? String(row.countries[0] ?? '') : null,
    }));
    return { entrants: entrants.length, players: count(players), teams: count(teams) };
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('editions/:id')
  async update(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    const input = updateEditionSchema.parse(body);
    const updated = await updateEdition(
      this.repo(), this.audit(), editionId, input, undefined, this.gates.opener(request.userId),
    );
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
  async status(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    const { status } = updateEditionStatusSchema.parse(body);
    const updated = await updateEditionStatus(
      this.repo(), this.audit(), editionId, status, undefined, this.gates.opener(request.userId),
    );
    await this.observer().editionStatusChanged(editionId);
    return updated;
  }
  private sitePages() { return createSitePageRepository(this.dbRead, this.dbWrite); }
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
      discordProvisioner(),
    );
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:id/message-templates')
  async messageTemplates(@Param('id') id: string) {
    return getMessageTemplates(this.repo(), await this.requireEditionId(requireEntityId(id)));
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Put('editions/:id/message-templates')
  async putMessageTemplate(@Param('id') id: string, @Body() body: unknown) {
    return saveMessageTemplate(
      this.repo(), this.audit(), await this.requireEditionId(requireEntityId(id)), saveMessageTemplateSchema.parse(body),
    );
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('editions/:id/message-templates/test')
  async testMessageTemplate(@Param('id') id: string, @Body() body: unknown) {
    const enqueue = (editionId: number, input: TestMessageDto) => recordOutboxEvent(this.dbWrite, {
      aggregateType: 'edition', aggregateId: String(editionId), type: 'edition.message_test_requested',
      payload: { ...input, editionId },
    });
    return requestTestMessage(
      this.repo(), this.audit(), enqueue, await this.requireEditionId(requireEntityId(id)), testMessageSchema.parse(body),
    );
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('editions/:id/discord-setup/apply')
  async applyDiscordSetup(@Param('id') id: string) {
    const editionId = await this.requireEditionId(requireEntityId(id));
    const result = await oneApplyAtATime(editionId, () => applyDiscordSetup(this.repo(), editionId, discordProvisioner()));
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
  private repo() { return editionRepository(this.dbRead, this.dbWrite); }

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

  private sitePages() { return createSitePageRepository(this.dbRead, this.dbWrite); }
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
  providers: [BbxData, 
    {
      // Cache only: fail fast so a Redis outage never holds a request.
      provide: BBX_REDIS,
      useFactory: () => {
        const redis = createRedisConnection(loadApiEnv().REDIS_URL, {
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          commandTimeout: 500,
        });
        redis.on('error', (error: Error) => bbxCacheLogger.debug('bbx.cache.redis_error', { error: error.message }));
        return redis;
      },
    },
    { provide: BBX_FRONTEND_URL, useFactory: () => loadApiEnv().FRONTEND_URL },
  ],
})
export class EditionModule {}
