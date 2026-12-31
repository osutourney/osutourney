import { PlatformModule } from '../platform/platform.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { LicenseController } from './license.controller.js';
import { CompetitionObserver } from '../competition/competition-observer.js';
import { listFreeAgentsPublic } from '@osutourney/roster';
import { isSingleDivisionEdition } from '@osutourney/wiring';
import { divisionRepository, myTeamsReader, tournamentDirectory } from './tournament-sources.js';
import {
  ForbiddenException,
  BadRequestException, ConflictException, Body, Controller, Delete, Get, Inject, Module, NotFoundException, Param, Patch, Post, Put, Query, Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Database } from '@osutourney/database';
import { createAuditWriter } from '@osutourney/audit';
import { StaffCapability } from '@osutourney/roster';
import { searchTournamentsBodySchema, tournamentCardsBodySchema } from '@osutourney/contracts';
import {
  createDivisionSchema,
  createTournamentSchema,
  ensureDefaultDivisionSchema,
  reorderDivisionsSchema,
  updateDivisionSchema,
  updateTournamentSchema,
} from '@osutourney/contracts/dashboard';
import { parseEntityId, parseUserId } from '@osutourney/contracts/ids';
import { apiKeyAllowsWrite, type ApiKeyAuthContext } from '@osutourney/identity';
import { reorderSitePagesSchema, upsertSitePageSchema } from '@osutourney/contracts/site-pages';
import {
  deleteSitePage,
  createSitePageRepository,
  getSitePageBySlug,
  listSitePages,
  reorderSitePages,
  upsertSitePage,
  readLatestEditionId,
} from '@osutourney/edition';
import {
  assertOwnedDivision, buildTournamentCards, createDivision, createTournament, deleteDivision, deleteTournament,
  createTournamentRepository, ensureDefaultDivision, getDivision,
  getTournament, listDivisions, listMyTeamCards, listMyTournamentCards, listTournamentDivisionsPublic,
  listOwnedOrOwnerlessTournaments, listTournamentsByGuild, reorderDivisions, resolveEditionId,
  resolveTournamentId, searchTournamentsPublic, updateDivision, updateTournament,
} from '@osutourney/tournament';
import { ZodError, type ZodTypeAny } from 'zod';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { DiscordLinkedGuard } from '../identity/discord-linked.guard.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { RosterModule } from '../roster/roster.module.js';
import { requireEntityId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';
import { wantsListPage } from '@osutourney/contracts/pagination';

function parseBody<T extends ZodTypeAny>(schema: T, body: unknown): ReturnType<T['parse']> {
  try {
    return schema.parse(body ?? {});
  } catch (error) {
    // Duplicate zod copies break `instanceof` across workspace packages.
    if (error instanceof ZodError || (error && typeof error === 'object' && (error as { name?: string }).name === 'ZodError')) {
      const flattened = typeof (error as ZodError).flatten === 'function'
        ? (error as ZodError).flatten()
        : { formErrors: [String(error)], fieldErrors: {} };
      throw new BadRequestException(flattened);
    }
    throw error;
  }
}

type AuthRequest = Request & { userId?: string; auth?: ApiKeyAuthContext | { kind: 'jwt'; userId: string } };

@Controller('dashboard')
class TournamentController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly guildAdmin: GuildAdminAccessService,
  ) {}
  private tournaments() { return createTournamentRepository(this.dbRead, this.dbWrite); }
  private divisions() { return divisionRepository(this.dbRead, this.dbWrite); }
  private audit() { return createAuditWriter(this.dbWrite); }

  private observer() { return new CompetitionObserver(this.dbRead, this.dbWrite); }

  private async requireEditionId(ref: string | number) {
    const id = await resolveEditionId(this.dbRead, ref);
    if (!id) throw new NotFoundException('Edition not found');
    return id;
  }

  /** Legacy tournament-scoped routes resolve to that tournament's latest edition. */
  private async editionForTournament(ref: string | number) {
    const tournamentId = await resolveTournamentId(this.dbRead, ref);
    if (!tournamentId) throw new NotFoundException('Tournament not found');
    const editionId = await readLatestEditionId(this.dbRead, tournamentId);
    if (!editionId) throw new NotFoundException('Edition not found');
    return editionId;
  }

  @Get('my-tournaments')
  async myTournaments(@Req() request: AuthRequest, @Query() query: Record<string, string>) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    const rows = await listMyTournamentCards(tournamentDirectory(this.dbRead), request.userId);
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'edition_name', 'status', 'tournament_name'],
      filter: (row, record) => {
        if (record.status && String(row.status ?? '') !== record.status) return false;
        if (record.involvement && record.involvement !== 'all') {
          const staff = row.is_staff === true || row.involvement === 'staff' || row.involvement === 'both';
          const player = row.is_player === true || row.involvement === 'player' || row.involvement === 'both';
          if (record.involvement === 'staff' && !staff) return false;
          if (record.involvement === 'player' && !player) return false;
          if (record.involvement === 'both' && !(staff && player)) return false;
        }
        return true;
      },
      facets: (all) => ({
        statuses: [...new Set(all.map((row) => String(row.status ?? '')).filter(Boolean))].sort(),
      }),
    });
  }

  @Get('my-teams')
  async myTeams(@Req() request: AuthRequest, @Query() query: Record<string, string>) {
    if (!request.userId) throw new UnauthorizedException('Authentication required');
    const rows = await listMyTeamCards(myTeamsReader(this.dbRead), request.userId);
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'tournament_name', 'edition_name', 'gamemode'],
      filter: (row, record) => {
        if (record.tournament && String(row.tournament_id ?? '') !== record.tournament) return false;
        if (record.edition && String(row.edition_id ?? '') !== record.edition) return false;
        if (record.gamemode && String(row.gamemode ?? '') !== record.gamemode) return false;
        return true;
      },
      facets: (all) => ({
        tournaments: [...new Map(all.map((row) => [String(row.tournament_id ?? ''), String(row.tournament_name ?? row.tournament_id ?? '')])).entries()]
          .filter(([id]) => id)
          .map(([value, label]) => ({ value, label })),
        editions: all.map((row) => ({
          value: String(row.edition_id ?? ''),
          label: String(row.edition_name ?? row.edition_id ?? ''),
          tournament: String(row.tournament_id ?? ''),
        })).filter((row) => row.value),
        gamemodes: [...new Set(all.map((row) => String(row.gamemode ?? '')).filter(Boolean))].sort(),
      }),
    });
  }

  /**
   * Anyone with Discord linked may create a tournament and owns it. A server is optional, and
   * linking one takes administering it. An integration key creates only in its own server.
   */
  @UseGuards(DiscordLinkedGuard)
  @Post('tournaments')
  async createTournament(@Body() body: unknown, @Req() request: AuthRequest) {
    const input = createTournamentSchema.parse(body);
    const auth = request.auth;
    if (auth?.kind === 'apiKey') {
      if (!apiKeyAllowsWrite(auth) || input.main_guild_id !== auth.guildId) {
        throw new ForbiddenException('The API key may only create tournaments in its own server');
      }
    } else if (input.main_guild_id && !await this.guildAdmin.isGuildAdmin(request.userId, input.main_guild_id)) {
      throw new ForbiddenException('You must administer the Discord server to link it to a tournament');
    }
    const ownerUserId = auth?.kind === 'apiKey' ? null : parseUserId(request.userId) ?? null;
    return createTournament(this.tournaments(), this.audit(), { ...input, ownerUserId }, request.userId);
  }

  /** The dashboard: tournaments the signed-in user owns, is staff of or administers. */
  @Get('managed-tournaments')
  async managedTournaments(@Req() request: AuthRequest, @Query() query: Record<string, string>) {
    const userId = parseUserId(request.userId);
    if (!userId) throw new UnauthorizedException('Authentication required');
    const [mine, involved] = await Promise.all([
      listOwnedOrOwnerlessTournaments(this.dbRead, userId),
      listMyTournamentCards(tournamentDirectory(this.dbRead), String(userId)),
    ]);
    const ids = new Set<number>(involved.filter((card) => card.is_staff).map((card) => Number(card.tournament_id)));
    for (const row of mine) {
      if (await this.guildAdmin.runsTournament(userId, { hostOwnerId: row.ownerUserId, hostGuildId: row.main_guild_id })) {
        ids.add(row.id);
      }
    }
    const cards = ids.size === 0 ? [] : await buildTournamentCards(
      tournamentDirectory(this.dbRead),
      { tournament_ids: [...ids] },
      { includeDrafts: true, allowWithoutEdition: true },
    );
    return respondList(cards as Array<Record<string, unknown>>, query, { keys: ['name', 'short_name'] });
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('tournaments')
  async listTournaments(
    @Query('guildId') guildId?: string,
    @Query('guild_id') guildIdSnake?: string,
    @Query() query: Record<string, string> = {},
  ) {
    const id = (guildId || guildIdSnake || '').trim();
    if (!id) return wantsListPage(query) ? respondList([], query) : [];
    const rows = await listTournamentsByGuild(this.tournaments(), id) as Array<{ id: number; name?: string }>;
    if (rows.length === 0) return wantsListPage(query) ? respondList([], query) : [];
    const needle = (query.q ?? '').trim().toLowerCase();
    const matched = needle
      ? rows.filter((row) => `${row.name ?? ''} ${row.id}`.toLowerCase().includes(needle))
      : rows;
    const pageQuery = wantsListPage(query) ? respondList(matched, { ...query, q: '' }) : null;
    const window = pageQuery && !Array.isArray(pageQuery) ? pageQuery.items : matched;
    // Dashboard: include drafts + tournaments that still have no edition. Cards accept 80 ids.
    const cards = [];
    for (let index = 0; index < window.length; index += 80) {
      const chunk = window.slice(index, index + 80);
      cards.push(...await buildTournamentCards(
        tournamentDirectory(this.dbRead),
        { tournament_ids: chunk.map((row) => row.id) },
        { includeDrafts: true, allowWithoutEdition: true },
      ));
    }
    if (!pageQuery || Array.isArray(pageQuery)) return cards;
    return { items: cards, meta: pageQuery.meta };
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('tournaments/:id')
  async getTournament(@Param('id') id: string) {
    const resolved = await resolveTournamentId(this.dbRead, requireEntityId(id));
    if (!resolved) throw new NotFoundException('Tournament not found');
    return getTournament(this.tournaments(), resolved);
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('tournaments/:id')
  async updateTournament(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const resolved = await resolveTournamentId(this.dbRead, requireEntityId(id));
    if (!resolved) throw new NotFoundException('Tournament not found');
    const input = updateTournamentSchema.parse(body);
    await this.assertMayMove(resolved, input.main_guild_id, request.userId);
    const updated = await updateTournament(this.tournaments(), this.audit(), resolved, input);
    return updated;
  }

  /** The bot acts in the server of a tournament: moving it there takes administering that server. */
  private async assertMayMove(tournamentId: number, guildId: string | null | undefined, userId: string | undefined) {
    // Unlinking (null) takes nothing beyond managing the tournament.
    if (!guildId) return;
    const current = await getTournament(this.tournaments(), tournamentId) as { main_guild_id?: string | null } | undefined;
    if (current?.main_guild_id === guildId) return;
    if (!await this.guildAdmin.isGuildAdmin(userId, guildId)) {
      throw new ForbiddenException('You must administer the Discord server to move the tournament to it');
    }
  }

  private sitePages() { return createSitePageRepository(this.dbRead, this.dbWrite); }
  private async sitePageScope(id: string) {
    const tournamentId = await resolveTournamentId(this.dbRead, requireEntityId(id));
    if (!tournamentId) throw new NotFoundException('Tournament not found');
    return { tournamentId, editionId: null };
  }
  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Get('tournaments/:id/pages')
  async listPages(@Param('id') id: string) {
    return listSitePages(this.sitePages(), await this.sitePageScope(id));
  }
  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Put('tournaments/:id/pages')
  async upsertPage(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const { page } = parseBody(upsertSitePageSchema, body);
    return upsertSitePage(this.sitePages(), this.audit(), await this.sitePageScope(id), page, request.userId);
  }
  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Patch('tournaments/:id/pages/order')
  async reorderPages(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const { ids } = parseBody(reorderSitePagesSchema, body);
    return reorderSitePages(this.sitePages(), this.audit(), await this.sitePageScope(id), ids, request.userId);
  }
  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Delete('tournaments/:id/pages/:slug')
  async deletePage(@Param('id') id: string, @Param('slug') slug: string, @Req() request: AuthRequest) {
    const removed = await deleteSitePage(this.sitePages(), this.audit(), await this.sitePageScope(id), slug, request.userId);
    if (!removed) throw new NotFoundException('Page not found');
    return removed;
  }

  @RequireStaffCapability(StaffCapability.ManageAll)
  @Delete('tournaments/:id')
  async deleteTournament(@Param('id') id: string) {
    const resolved = await resolveTournamentId(this.dbRead, requireEntityId(id));
    if (!resolved) throw new NotFoundException('Tournament not found');
    return deleteTournament(this.tournaments(), this.audit(), resolved);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/divisions')
  async listEditionDivisions(@Param('editionId') editionId: string) {
    return listDivisions(this.divisions(), await this.requireEditionId(editionId));
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('editions/:editionId/divisions/ensure-default')
  async ensureDefault(@Param('editionId') editionId: string) {
    const parsed = ensureDefaultDivisionSchema.parse({ edition_id: editionId });
    const resolved = await this.requireEditionId(parsed.edition_id);
    const division = await ensureDefaultDivision(this.divisions(), this.audit(), resolved) as { id?: number } | undefined;
    await this.observer().divisionAdded(resolved, division?.id);
    return division;
  }

  /** Legacy alias: resolves the tournament to its latest edition. */
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('tournaments/:id/divisions')
  async listTournamentDivisions(@Param('id') tournamentId: string) {
    return listDivisions(this.divisions(), await this.editionForTournament(tournamentId));
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('tournaments/:id/divisions/ensure-default')
  async ensureDefaultForTournament(@Param('id') tournamentId: string) {
    const editionId = await this.editionForTournament(tournamentId);
    const division = await ensureDefaultDivision(this.divisions(), this.audit(), editionId) as { id?: number } | undefined;
    await this.observer().divisionAdded(editionId, division?.id);
    return division;
  }

  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('divisions')
  async createDivision(@Body() body: unknown) {
    const raw = (body ?? {}) as Record<string, unknown>;
    const parsed = createDivisionSchema.parse({
      ...raw,
      edition_id: raw.edition_id ?? raw.tournament_id,
    });
    const editionId = raw.edition_id == null && raw.tournament_id != null
      ? await this.editionForTournament(raw.tournament_id as string | number)
      : await this.requireEditionId(parsed.edition_id);
    if (await isSingleDivisionEdition(this.dbWrite, editionId)
      && (await listDivisions(this.divisions(), editionId)).length > 0) {
      throw new ConflictException('This edition uses a single division');
    }
    const created = await createDivision(this.divisions(), this.audit(), {
      ...parsed,
      edition_id: editionId,
    }) as { id?: number } | undefined;
    await this.observer().divisionAdded(editionId, created?.id);
    return created;
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('divisions')
  async listDivisions(@Query('editionId') editionId?: string, @Query('tournamentId') tournamentId?: string) {
    const resolved = editionId
      ? await this.requireEditionId(editionId)
      : await this.editionForTournament(tournamentId ?? '');
    return listDivisions(this.divisions(), resolved);
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('divisions/by-edition/:id')
  async listByEditionAlias(@Param('id') editionId: string) {
    return listDivisions(this.divisions(), await this.requireEditionId(editionId));
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('divisions/by-tournament/:id')
  async listByTournamentAlias(@Param('id') tournamentId: string) {
    return listDivisions(this.divisions(), await this.editionForTournament(tournamentId));
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('divisions/:id')
  getDivision(@Param('id') id: string) {
    const resolved = parseEntityId(id);
    if (!resolved) throw new NotFoundException('Division not found');
    return getDivision(this.divisions(), resolved);
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('divisions/reorder')
  async reorder(@Body() body: unknown) {
    const input = reorderDivisionsSchema.parse(body);
    return reorderDivisions(
      this.divisions(), this.audit(), await this.requireEditionId(input.edition_id), input.divisionIds,
    );
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Post('divisions/reorder/:id')
  async reorderAlias(@Param('id') editionId: string, @Body() body: unknown) {
    const input = reorderDivisionsSchema.parse({ ...(body as object), edition_id: editionId });
    return reorderDivisions(
      this.divisions(), this.audit(), await this.requireEditionId(input.edition_id), input.divisionIds,
    );
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Patch('divisions/:id')
  async updateDivision(@Param('id') id: string, @Body() body: unknown) {
    const resolved = parseEntityId(id);
    if (!resolved) throw new NotFoundException('Division not found');
    const updated = await updateDivision(
      this.divisions(), this.audit(), resolved, updateDivisionSchema.parse(body),
    ) as { id?: number; edition_id?: number } | undefined;
    const editionId = updated?.edition_id;
    if (editionId != null) await this.observer().divisionAdded(editionId, updated?.id ?? resolved);
    return updated;
  }
  @RequireStaffCapability(StaffCapability.ManageAll)
  @Delete('divisions/:id')
  deleteDivision(@Param('id') id: string) {
    const resolved = parseEntityId(id);
    if (!resolved) throw new NotFoundException('Division not found');
    return deleteDivision(this.divisions(), this.audit(), resolved);
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/divisions/:id/assert-owned')
  async assertOwned(@Param('editionId') editionId: string, @Param('id') id: string) {
    const eid = await this.requireEditionId(editionId);
    const did = parseEntityId(id);
    if (!did) throw new NotFoundException('Division not found');
    return assertOwnedDivision(this.divisions(), did, eid);
  }
}

@Controller('site')
class SiteTournamentController {
  constructor(@Inject(DB_READ) private readonly dbRead: Database) {}

  private tournaments() {
    return createTournamentRepository(this.dbRead, this.dbRead);
  }

  private async requireTournamentId(ref: string | number) {
    const id = await resolveTournamentId(this.dbRead, ref);
    if (!id) throw new NotFoundException('Tournament not found');
    return id;
  }

  private async requireEditionId(ref: string | number) {
    const id = await resolveEditionId(this.dbRead, ref);
    if (!id) throw new NotFoundException('Edition not found');
    return id;
  }

  @Post('tournament-cards')
  async cards(@Body() body: unknown) {
    const parsed = parseBody(tournamentCardsBodySchema, body);
    const known = (ids: Array<number | null | undefined>) => ids.filter((id): id is number => Boolean(id));
    const [tournament_ids, edition_ids] = await Promise.all([
      Promise.all((parsed.tournament_ids ?? []).map((ref) => resolveTournamentId(this.dbRead, ref))).then(known),
      Promise.all((parsed.edition_ids ?? []).map((ref) => resolveEditionId(this.dbRead, ref))).then(known),
    ]);
    return buildTournamentCards(tournamentDirectory(this.dbRead), { tournament_ids, edition_ids });
  }

  @Post('tournaments/search')
  search(@Body() body: unknown) {
    return searchTournamentsPublic(tournamentDirectory(this.dbRead), parseBody(searchTournamentsBodySchema, body));
  }

  @Get('editions/:editionId/divisions')
  async divisions(@Param('editionId') editionId: string) {
    return listTournamentDivisionsPublic(this.dbRead, await this.requireEditionId(editionId));
  }

  @Get('tournaments/:id/divisions')
  async divisionsByTournament(@Param('id') id: string) {
    const tournamentId = await this.requireTournamentId(id);
    const editionId = await readLatestEditionId(this.dbRead, tournamentId);
    if (!editionId) return [];
    return listTournamentDivisionsPublic(this.dbRead, editionId);
  }

  /** V1 has no tryouts. Legacy clients get an empty read-only list. */
  @Get('tournaments/:id/tryouts')
  tryouts() { return []; }

  /** Published BBCode pages of the tournament hub. */
  @Get('tournaments/:id/pages')
  async pages(@Param('id') id: string) {
    const scope = { tournamentId: await this.requireTournamentId(id), editionId: null };
    return listSitePages(createSitePageRepository(this.dbRead, this.dbRead), scope, { publishedOnly: true });
  }

  @Get('tournaments/:id/pages/:slug')
  async page(@Param('id') id: string, @Param('slug') slug: string) {
    const scope = { tournamentId: await this.requireTournamentId(id), editionId: null };
    const page = await getSitePageBySlug(createSitePageRepository(this.dbRead, this.dbRead), scope, slug, { publishedOnly: true });
    if (!page) throw new NotFoundException('Page not found');
    return page;
  }

  @Get('editions/:editionId/free-agents')
  async freeAgents(@Param('editionId') editionId: string, @Query() query: Record<string, string> = {}) {
    const rows = await listFreeAgentsPublic(this.dbRead, await this.requireEditionId(editionId));
    return respondList(rows as Array<Record<string, unknown>>, query, { keys: ['username', 'name'] });
  }
}

@Module({
  imports: [RosterModule, IdentityModule, PlatformModule],
  controllers: [TournamentController, SiteTournamentController, LicenseController],
})
export class TournamentModule {}
