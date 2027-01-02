import { RosterData } from './roster-data.js';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  SetMetadata,
} from '@nestjs/common';
import { STAFF_EDITION_WIDE_KEY } from './staff-capability.constants.js';
import { loadApiEnv } from '@osutourney/config';
import {
  assignPlayerTeamSchema,
  balanceFreeAgentsSchema,
  createInviteSchema,
  createStaffMemberSchema,
  createTeamSchema,
  finalizeScreeningSchema,
  inviteActionSchema,
  QUEUE_NAMES,
  registerPlayerSchema,
  repairRosterSchema,
  screeningAnnounceResultsSchema,
  screenPlayerSchema,
  setStaffStatusSchema,
  transferRosterSchema,
  updatePlayerSchema,
  updatePlayerStatusSchema,
  updateStaffMemberSchema,
  updateTeamSchema,
} from '@osutourney/contracts';
import { matchesQuery } from '@osutourney/contracts/pagination';
import { importRatingsSchema } from '@osutourney/contracts/roster-rules';
import { reviewScreeningAppealSchema } from '@osutourney/contracts/screening-appeal';
import { respondList, uniqueValues } from '../../list-page.js';
import {
  distinctRoles,
  parseIdList,
  playerListFilter,
  staffListFilter,
  teamListFilter,
  withTeamName,
} from './roster-list-filters.js';
import { createQueue } from '@osutourney/queue';
import {
  buildScreeningQueueItems,
  groupScreeningQueue,
  RosterService,
  ScreeningAppealService,
  screeningQueueTab,
  StaffCapability,
  EditionResolverService,
} from '@osutourney/roster';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { RosterObserver } from './roster-observer.js';
import { RequireStaffCapability } from './require-staff-capability.decorator.js';

type AuthRequest = { userId?: string };

@Controller('dashboard')
export class RosterController {
  private readonly autoScreenQueue = createQueue(QUEUE_NAMES.rosterAutoScreen, loadApiEnv().REDIS_URL);
  private readonly refreshStatsQueue = createQueue(QUEUE_NAMES.rosterRefreshStats, loadApiEnv().REDIS_URL);

  constructor(
    private readonly roster: RosterService,
    private readonly appeals: ScreeningAppealService,
    private readonly observer: RosterObserver,
    private readonly data: RosterData,
    private readonly editions: EditionResolverService,
  ) {}

  @Post('players')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  async registerPlayer(@Body() body: unknown) {
    const input = registerPlayerSchema.parse(body);
    const { edition_id, user_id, ...extras } = input;
    const editionId = requireEntityId(edition_id);
    const userId = requireUserId(user_id);
    const created = await this.roster.registerPlayer(editionId, userId, extras);
    await this.observer.playerRegistered(editionId, userId);
    return created;
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('players')
  async listPlayers(
    @Query('edition_id') edition_id: string,
    @Query('withoutTeam') withoutTeam?: string,
    @Query() query?: Record<string, string>,
  ) {
    const editionId = requireEntityId(edition_id, 'Edition');
    const rows = await this.roster.listPlayers(editionId, withoutTeam === 'true');
    const teams = await this.roster.listTeamsByEdition(editionId);
    return respondList(withTeamName(rows, teams), query, {
      keys: ['username', 'status', 'team_name', 'country', 'countryCode'],
      filter: playerListFilter,
      facets: (all) => ({
        statuses: uniqueValues(all, 'status'),
        tiers: uniqueValues(all, 'tier'),
        teams: teams.map((team) => ({ id: String(team.id), name: String(team.name ?? team.id) })),
        divisions: uniqueValues(all, 'division_id'),
      }),
    });
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('players/:id')
  getPlayer(@Param('id') id: string) {
    return this.roster.getPlayer(requireEntityId(id, 'Player'));
  }

  @Patch('players/:id')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  updatePlayer(@Param('id') id: string, @Body() body: unknown) {
    return this.roster.updatePlayer(requireEntityId(id, 'Player'), updatePlayerSchema.parse(body));
  }

  @Patch('players/:id/status')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  updatePlayerStatus(@Param('id') id: string, @Body() body: unknown) {
    return this.roster.updatePlayerStatus(requireEntityId(id, 'Player'), updatePlayerStatusSchema.parse(body).status);
  }

  @Post('players/:id/assign-team')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  async assignToTeam(@Param('id') id: string, @Body() body: unknown) {
    const input = assignPlayerTeamSchema.parse(body);
    const playerId = requireEntityId(id, 'Player');
    const teamId = requireEntityId(input.team_id, 'Team');
    const updated = await this.roster.assignToTeam(playerId, teamId, input.isReserve ?? false, input);
    if (updated?.user_id != null) {
      await this.observer.teamJoined(teamId, Number(updated.user_id));
    }
    return updated;
  }

  /** Reads rank, PP and badges of every player from osu! again (worker job). */
  @Post('editions/:editionId/players/refresh-stats')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  refreshStats(@Param('editionId') editionId: string) {
    return this.roster.enqueueRefreshStats(requireEntityId(editionId, 'Edition'), this.refreshStatsQueue);
  }

  /** External ratings, by osu! id or username. */
  @Post('editions/:editionId/players/ratings')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  importRatings(@Param('editionId') editionId: string, @Body() body: unknown) {
    return this.roster.importRatings(requireEntityId(editionId, 'Edition'), importRatingsSchema.parse(body).rows);
  }

  @Post('players/:id/refresh-osu')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  async refreshPlayerOsu(@Param('id') id: string) {
    return this.roster.refreshPlayerFromOsu(requireEntityId(id, 'Player'));
  }

  @Post('players/:id/release')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  releaseFromTeam(@Param('id') id: string) {
    return this.roster.releaseFromTeam(requireEntityId(id, 'Player'));
  }

  @Post('teams')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  async createTeam(@Body() body: unknown) {
    const created = await this.roster.createTeam(createTeamSchema.parse(body)) as {
      id?: number; captain_id?: number | null
    };
    if (created?.id != null) {
      await this.observer.teamCreated(created.id, created.captain_id);
    }
    return created;
  }

  @Patch('teams/:id')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  async updateTeam(@Param('id') id: string, @Body() body: unknown) {
    const teamId = requireEntityId(id, 'Team');
    const input = updateTeamSchema.parse(body);
    const updated = await this.roster.updateTeam(teamId, input) as { name?: string };
    if (typeof input.name === 'string' && input.name) {
      await this.observer.teamRenamed(teamId, input.name);
    }
    return updated;
  }

  @Delete('teams/:id')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  async deleteTeam(@Param('id') id: string) {
    const teamId = requireEntityId(id, 'Team');
    const before = await this.roster.getTeam(teamId) as {
      settings?: unknown; edition_id?: number | null
    } | null;
    const deleted = await this.roster.deleteTeam(teamId);
    if (deleted && before) {
      await this.observer.teamDeleted(teamId, before);
    }
    return deleted;
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('teams')
  async listTeams(@Query('edition_id') edition_id: string, @Query() query?: Record<string, string>) {
    const editionId = requireEntityId(edition_id, 'Edition');
    const [teams, players] = await Promise.all([
      this.roster.listTeamsByEdition(editionId),
      this.roster.listPlayers(editionId),
    ]);
    const rows = teams.map((team) => ({
      ...team,
      members: players
        .filter((player) => player.team_id === team.id)
        .map(({ id, username, avatarUrl, pp }) => ({ id, username, avatarUrl, pp })),
    }));
    const ids = parseIdList(query?.ids);
    const scoped = ids.length ? rows.filter((row) => ids.includes(String(row.id))) : rows;
    if (ids.length && !query?.page) return scoped;
    return respondList(scoped, query, {
      keys: ['name', 'status', 'captainUsername'],
      filter: teamListFilter,
      facets: (all) => ({
        statuses: uniqueValues(all, 'status'),
        divisions: uniqueValues(all, 'division_id'),
      }),
    });
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('teams/:id')
  getTeam(@Param('id') id: string) {
    return this.roster.getTeam(requireEntityId(id, 'Team'));
  }

  @Post('staff-members')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async createStaffMember(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = createStaffMemberSchema.parse(body);
    const actorId = request.userId ? requireUserId(request.userId) : undefined;
    const created = await this.roster.createStaffMember({
      ...input,
      active: input.active ?? true,
    }, actorId, { guarded: true }) as { id?: number; edition_id?: number; user_id?: number; roles?: string[]; active?: boolean };
    if (created?.active !== false) await this.observer.staffChanged(created, true);
    return created;
  }

  @Patch('staff-members/:id/status')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async setStaffStatus(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    const staffId = requireEntityId(id, 'Staff member');
    const active = setStaffStatusSchema.parse(body).active;
    const actorId = request.userId ? requireUserId(request.userId) : undefined;
    const updated = await this.roster.setStaffStatus(staffId, active, actorId, { guarded: true }) as {
      edition_id?: number; user_id?: number; roles?: string[]; active?: boolean
    };
    await this.observer.staffChanged(updated);
    return updated;
  }

  @Patch('staff-members/:id')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async updateStaffMember(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    const staffId = requireEntityId(id, 'Staff member');
    const input = updateStaffMemberSchema.parse(body);
    const actorId = request.userId ? requireUserId(request.userId) : undefined;
    const updated = await this.roster.updateStaffMember(staffId, input, actorId, { guarded: true }) as {
      edition_id?: number; user_id?: number; roles?: string[]; active?: boolean
    };
    await this.observer.staffChanged(updated);
    return updated;
  }

  @Post('staff-members/:id/approve')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async approveStaffMember(@Req() request: AuthRequest, @Param('id') id: string) {
    const staffId = requireEntityId(id, 'Staff member');
    const actorId = request.userId ? requireUserId(request.userId) : undefined;
    const updated = await this.roster.setStaffStatus(staffId, true, actorId, { guarded: true }) as {
      edition_id?: number; user_id?: number; roles?: string[]
    };
    await this.observer.staffChanged(updated, true);
    return updated;
  }

  @Post('staff-members/:id/reject')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async rejectStaffMember(@Req() request: AuthRequest, @Param('id') id: string) {
    const staffId = requireEntityId(id, 'Staff member');
    const actorId = request.userId ? requireUserId(request.userId) : undefined;
    // Ensure actor can mutate (self/host rules), then delete the application.
    const row = await this.roster.setStaffStatus(staffId, false, actorId, { guarded: true }) as {
      edition_id?: number; user_id?: number; roles?: string[]
    };
    await this.observer.staffChanged(row, false);
    await this.roster.deleteStaffMember(staffId);
    return { ok: true };
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('staff-members')
  async listStaff(@Query('edition_id') edition_id: string, @Query() query?: Record<string, string>) {
    const rows = await this.roster.listStaff(requireEntityId(edition_id, 'Edition'));
    return respondList(rows, query, {
      keys: ['username', 'discordId'],
      filter: staffListFilter,
      facets: (all) => ({ roles: distinctRoles(all) }),
    });
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('staff-members/capabilities/manage-all')
  hasManageAll(@Query('edition_id') edition_id: string, @Query('user_id') user_id: string) {
    return this.roster.hasManageAll(requireEntityId(edition_id, 'Edition'), requireUserId(user_id));
  }

  @Post('team-invites')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  createInvite(@Body() body: unknown) {
    return this.roster.createInvite(createInviteSchema.parse(body));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('team-invites')
  listInvites(@Query('team_id') team_id: string) {
    return this.roster.listInvites(requireEntityId(team_id, 'Team'));
  }

  @Post('team-invites/:id/accept')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  async acceptInvite(@Param('id') id: string, @Body() body: unknown) {
    const inviteId = requireEntityId(id, 'Invite');
    const userId = inviteActionSchema.parse(body).user_id;
    const invite = await this.roster.acceptInvite(inviteId, userId);
    if (invite?.team_id != null && invite.user_id != null) {
      await this.observer.teamJoined(Number(invite.team_id), Number(invite.user_id));
    }
    return invite;
  }

  @Post('team-invites/:id/reject')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  rejectInvite(@Param('id') id: string, @Body() body: unknown) {
    return this.roster.rejectInvite(requireEntityId(id, 'Invite'), inviteActionSchema.parse(body).user_id);
  }

  @Post('team-invites/:id/cancel')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  cancelInvite(@Param('id') id: string) {
    return this.roster.cancelInvite(requireEntityId(id, 'Invite'));
  }

  @Post('screenings')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  screenPlayer(@Body() body: unknown) {
    return this.roster.screenPlayer(screenPlayerSchema.parse(body));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('screenings')
  async listScreenings(@Query('edition_id') edition_id: string, @Query() query?: Record<string, string>) {
    const rows = await this.roster.listScreenings(requireEntityId(edition_id, 'Edition'));
    return respondList(rows, query, { keys: ['status', 'player_id'] });
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('screenings/queue')
  async screeningQueue(@Query('edition_id') edition_id: string, @Query() query: Record<string, string>) {
    const editionId = requireEntityId(edition_id, 'Edition');
    const [playerRows, screeningRows] = await Promise.all([
      this.roster.listPlayers(editionId),
      this.roster.listScreenings(editionId),
    ]);
    const needle = (query.q ?? '').trim();
    const queue = groupScreeningQueue(
      buildScreeningQueueItems(playerRows, screeningRows),
      (item) => !needle || matchesQuery(item as unknown as Record<string, unknown>, needle, ['username', 'status', 'playerId']),
    );
    const scoped = queue[screeningQueueTab(query.tab)];
    return respondList(scoped, { ...query, page: query.page ?? '1', q: '' }, {
      extraMeta: {
        counts: { pending: queue.pending.length, reviewed: queue.reviewed.length, appeals: queue.appeals.length },
      },
    });
  }

  @Post('screenings/:id/revert')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  revertScreening(@Param('id') id: string) {
    return this.roster.revertScreening(requireEntityId(id, 'Screening'));
  }

  @Post('screenings/:id/finalize')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  finalizeScreening(@Param('id') id: string, @Body() body: unknown) {
    const input = finalizeScreeningSchema.parse(body);
    return this.roster.finalizeScreening(requireEntityId(id, 'Screening'), input.status, input);
  }

  /** Enqueue bulk auto-approve for players that pass edition eligibility (one worker job). */
  @Post('editions/:editionId/screenings/auto-approve')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  autoApproveScreenings(@Param('editionId') editionId: string) {
    return this.roster.enqueueAutoScreen(requireEntityId(editionId, 'Edition'), this.autoScreenQueue);
  }

  @Get('job-runs/:id')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  async getJobRun(@Param('id') id: string, @Query() query: Record<string, string>) {
    const row = await this.roster.getJobRun(requireEntityId(id, 'JobRun'));
    // The role was checked on the edition named in the query: only its own runs are shown.
    const edition = (row?.input as { edition_id?: unknown } | undefined)?.edition_id;
    if (!row || String(edition) !== String(query.edition_id ?? query.editionId)) {
      throw new NotFoundException('Job run not found');
    }
    return row;
  }

  /** Staff reply and/or decision on a player's appeal (players file appeals via `/user/editions/:id/screening/appeals`). */
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  @Post('screenings/:id/appeals/review')
  reviewAppeal(@Param('id') id: string, @Req() request: { userId?: string }, @Body() body: unknown) {
    const input = reviewScreeningAppealSchema.parse(body);
    return this.appeals.review(
      requireEntityId(id, 'Screening'),
      requireUserId(request.userId ?? ''),
      input,
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('screenings/appeals')
  listAppeals(@Query('edition_id') edition_id: string) {
    return this.roster.listAppeals(requireEntityId(edition_id, 'Edition'));
  }

  @Get('editions/:editionId/screenings/announce-template')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  screeningAnnounceTemplate(@Param('editionId') editionId: string) {
    const env = loadApiEnv();
    return this.roster.getScreeningAnnounceTemplate(requireEntityId(editionId, 'Edition'), {
      frontendBaseUrl: env.FRONTEND_URL,
    });
  }

  @Post('editions/:editionId/screenings/announce-results')
  @RequireStaffCapability(StaffCapability.ManageScreenings)
  async announceScreeningResults(@Param('editionId') editionId: string, @Body() body: unknown) {
    const input = screeningAnnounceResultsSchema.parse(body ?? {});
    const env = loadApiEnv();
    const edition_id = requireEntityId(editionId, 'Edition');
    const { hostGuildId } = await this.editions.resolveScopeTarget('edition', edition_id);
    return this.roster.announceScreeningResults(edition_id, input, {
      frontendBaseUrl: env.FRONTEND_URL,
      saveAnnouncement: (id, settings) => this.data.saveEditionSettings(id, settings),
      postMessage: env.DISCORD_BOT_TOKEN
        ? async (channelId, content) => {
          // The bot is in many servers: it only writes in the one hosting this edition.
          const channel = await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}`, {
            headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
          });
          const { guild_id } = channel.ok ? await channel.json() as { guild_id?: string } : {};
          if (!hostGuildId || guild_id !== hostGuildId) {
            throw new BadRequestException('That channel is not part of the server of this edition');
          }
          const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
            method: 'POST',
            headers: {
              Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
              'Content-Type': 'application/json',
            },
            // No @everyone or @here from a text staff can edit freely; the role with the id of
            // the server is everyone too.
            body: JSON.stringify({
              content: content.replaceAll(`<@&${hostGuildId}>`, ''),
              allowed_mentions: { parse: ['users', 'roles'] },
            }),
          });
          if (!response.ok) return undefined;
          const json = await response.json() as { id?: string };
          return json.id;
        }
        : undefined,
    });
  }

  @Post('rosters/repair')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  repairRoster(@Body() body: unknown) {
    return this.roster.repairRoster(repairRosterSchema.parse(body));
  }

  @Post('rosters/transfer')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  transferRoster(@Body() body: unknown) {
    const input = transferRosterSchema.parse(body);
    return this.roster.transferRoster({
      player_id: input.player_id,
      to_team_id: (input.to_team_id ?? input.toTeamId)!,
      as_reserve: input.as_reserve ?? input.asReserve,
      force: input.force,
      reason: input.reason,
    });
  }

  @SetMetadata(STAFF_EDITION_WIDE_KEY, true)
  @Post('teams/balance-free-agents')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  balanceFreeAgents(@Body() body: unknown) {
    const input = balanceFreeAgentsSchema.parse(body);
    return this.roster.balanceFreeAgents(
      input.edition_id,
      input.include_existing_teams ?? input.includeExistingTeams ?? false,
    );
  }
}
