import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import {
  assignLobbyRoleSchema,
  createLobbySchema,
  ensureMatchSchema,
  importScoresRequestSchema,
  lobbyForfeitSchema,
  lobbyRoleSchema,
  lobbyTeamMutationSchema,
  scheduleLobbySchema,
  updateLobbySchema,
} from '@osutourney/contracts/competition';
import {
  addedLobbyStaff,
  addLobbyTeam as addLobbyTeamUseCase,
  asLobbySettings,
  assignLobbyRole,
  clearLobbyRole,
  clearLobbyRoles,
  closeLobby,
  closeLobbyAndAdvance,
  createLobby,
  removeLobbyTeam as removeLobbyTeamUseCase,
  deleteLobby,
  ensureMatch,
  forfeitLobby,
  getLobby,
  getLobbyStandings,
  getMatchByLobby,
  importOsuScores,
  joinLobbyStaff,
  leaveLobbyStaff,
  listLobbies,
  listMatches,
  lockLobbyScores,
  scheduleLobby,
  staffConflicts,
  unlockLobbyScores,
  updateLobby,
} from '@osutourney/competition';
import { DomainError } from '@osutourney/domain-kit';
import {
  EditionResolverService, StaffCapability, StaffPermissionService, lobbyRoleCapability,
} from '@osutourney/roster';
import { GuildAdminAccessService } from '../../discord-bot/guild-admin-access.service.js';
import { viewerHasCapability } from '../../roster/viewer-capability.js';
import { lobbiesOfMatches } from '../match-lobbies.js';
import { actingUserId } from '../../../acting-user.js';
import { type AuthRequest } from '../../identity/identity.module.js';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../../entity-id.js';
import { respondList } from '../../../list-page.js';
import { competitionLog, osuMatchFetcher } from '../competition-runtime.js';
import { addrefStreamers } from './streamer-addref.js';
import { CompetitionContext } from './competition-context.js';

/** Lobbies: schedule, roles, teams and results. */
@Controller('dashboard/competition')
export class LobbiesController {
  constructor(
    private readonly context: CompetitionContext,
    private readonly permissions: StaffPermissionService,
    private readonly editions: EditionResolverService,
    private readonly guildAdmin: GuildAdminAccessService,
  ) {}

  /** A lobby role is only for who has it on staff, whoever does the assigning. */
  private async assertHoldsRole(editionId: number | null, role: string, userId: number) {
    const capability = lobbyRoleCapability(role)!;
    const holds = editionId != null && await viewerHasCapability(
      { permissions: this.permissions, editions: this.editions, guildAdmin: this.guildAdmin },
      editionId, String(userId), capability,
    );
    if (!holds) throw DomainError.invalid(`This person is not on staff as ${role}`, 'STAFF_ROLE_REQUIRED');
  }

  private async assertStaffSettings(
    editionId: number | null, current: Record<string, unknown>, next: Record<string, unknown>,
  ) {
    for (const { role, userId } of addedLobbyStaff(current, next)) {
      await this.assertHoldsRole(editionId, role, userId);
    }
  }

  @Post('lobbies')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async createLobby(@Body() body: unknown) {
    const input = createLobbySchema.parse(body);
    await this.assertStaffSettings(input.edition_id, {}, input.settings);
    return createLobby(this.context.competition(), this.context.audit(), input);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id')
  getLobby(@Param('id') id: string) { return getLobby(this.context.competition(), requireEntityId(id)); }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies')
  async listLobbies(@Query('editionId') editionId: string, @Query() query: Record<string, string>) {
    const id = requireEntityId(editionId);
    const all = (await listLobbies(this.context.competition(), id)) as Array<Record<string, unknown>>;
    const matchIds = (query.match_ids ?? query.matchIds ?? '').split(',').map((value) => value.trim()).filter(Boolean);
    const rows = matchIds.length
      ? lobbiesOfMatches(all, (await listMatches(this.context.competition(), id)) as Array<Record<string, unknown>>, matchIds)
      : all;
    return respondList(rows, query, {
      keys: ['name', 'status'],
      filter: (row, record) => {
        if (record.round && String(row.round_id ?? row.roundId ?? '') !== record.round) return false;
        if (record.status && String(row.status ?? '') !== record.status) return false;
        const ids = (record.ids ?? '').split(',').map((id) => id.trim()).filter(Boolean);
        if (ids.length && !ids.includes(String(row.id ?? ''))) return false;
        return true;
      },
    });
  }

  @Patch('lobbies/:id')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async updateLobby(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const input = updateLobbySchema.parse(body);
    if (input.settings) {
      const lobby = await getLobby(this.context.competition(), lobbyId);
      await this.assertStaffSettings(
        await this.editions.resolveResource('lobby', lobbyId), asLobbySettings(lobby?.settings), input.settings,
      );
    }
    return updateLobby(this.context.competition(), this.context.audit(), lobbyId, input);
  }

  @Delete('lobbies/:id')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  deleteLobby(@Param('id') id: string) { return deleteLobby(this.context.competition(), this.context.audit(), requireEntityId(id)); }

  @Post('lobbies/:id/schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  scheduleLobby(@Param('id') id: string, @Body() body: unknown) {
    return scheduleLobby(this.context.competition(), this.context.audit(), requireEntityId(id), scheduleLobbySchema.parse(body));
  }

  @Post('lobbies/:id/close')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  closeLobby(@Param('id') id: string, @Query('advance') advance?: string) {
    if (advance === '1' || advance === 'true') {
      return closeLobbyAndAdvance(this.context.competition(), this.context.brackets(), this.context.audit(), requireEntityId(id));
    }
    return closeLobby(this.context.competition(), this.context.audit(), requireEntityId(id));
  }

  @Post('lobbies/:id/lock-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  lockScores(@Param('id') id: string) { return lockLobbyScores(this.context.competition(), this.context.audit(), requireEntityId(id)); }

  @Post('lobbies/:id/unlock-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  unlockScores(@Param('id') id: string) { return unlockLobbyScores(this.context.competition(), this.context.audit(), requireEntityId(id)); }

  @Post('lobbies/:id/roles/:role')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async assignRole(@Param('id') id: string, @Param('role') role: string, @Body() body: unknown) {
    const parsedRole = lobbyRoleSchema.parse(role);
    const lobbyId = requireEntityId(id);
    const { user_id: userId, primary } = assignLobbyRoleSchema.parse(body);
    await this.assertHoldsRole(await this.editions.resolveResource('lobby', lobbyId), parsedRole, userId);
    const updated = await assignLobbyRole(this.context.competition(), this.context.audit(), lobbyId, parsedRole, userId, undefined, primary);
    await this.addrefNewStreamer(lobbyId, parsedRole, userId);
    return updated;
  }

  /** A streamer who comes in while the bot has the room open gets `!mp addref` at once. */
  private async addrefNewStreamer(lobbyId: number, role: string, userId: number) {
    if (role !== 'streamer') return;
    try {
      const lobby = await this.context.competition().getLobby(lobbyId);
      if (lobby) await addrefStreamers(lobby, [userId], (ids) => this.context.users(ids));
    } catch (error) {
      // The role is already saved; the streamer can ask again from the lobby.
      competitionLog.warn('lobby.streamer_addref.failed', { lobbyId, error: String(error) });
    }
  }

  @Delete('lobbies/:id/roles/:role/:userId')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  removeRole(@Param('id') id: string, @Param('role') role: string, @Param('userId') userId: string) {
    return leaveLobbyStaff(
      this.context.competition(), this.context.audit(), requireEntityId(id), lobbyRoleSchema.parse(role),
      requireEntityId(userId),
    );
  }

  @Post('lobbies/:id/roles/:role/join')
  @RequireStaffCapability('lobbyRole')
  async joinRole(@Param('id') id: string, @Param('role') role: string, @Req() request: AuthRequest, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const parsedRole = lobbyRoleSchema.parse(role);
    const userId = actingUserId(request, assignLobbyRoleSchema.parse(body).user_id);
    const updated = await joinLobbyStaff(this.context.competition(), this.context.audit(), lobbyId, parsedRole, userId);
    await this.addrefNewStreamer(lobbyId, parsedRole, userId);
    return updated;
  }

  @Post('lobbies/:id/roles/:role/leave')
  @RequireStaffCapability('lobbyRole')
  leaveRole(@Param('id') id: string, @Param('role') role: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return leaveLobbyStaff(
      this.context.competition(), this.context.audit(), requireEntityId(id), lobbyRoleSchema.parse(role),
      actingUserId(request, assignLobbyRoleSchema.parse(body).user_id),
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/staff-conflicts')
  async listStaffConflicts(@Param('editionId') editionId: string) {
    return staffConflicts(await this.context.staffedLobbies(requireEntityId(editionId)));
  }

  @Delete('lobbies/:id/roles/:role')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  clearRole(@Param('id') id: string, @Param('role') role: string) {
    return clearLobbyRole(this.context.competition(), this.context.audit(), requireEntityId(id), lobbyRoleSchema.parse(role));
  }

  @Delete('lobbies/:id/roles')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  clearRoles(@Param('id') id: string) { return clearLobbyRoles(this.context.competition(), this.context.audit(), requireEntityId(id)); }

  @Post('lobbies/:id/forfeit')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  forfeit(@Param('id') id: string, @Body() body: unknown) {
    return forfeitLobby(
      this.context.competition(), this.context.audit(), requireEntityId(id), lobbyForfeitSchema.parse(body), undefined, this.context.brackets(),
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id/standings')
  async standings(@Param('id') id: string) {
    const lobby = await getLobby(this.context.competition(), requireEntityId(id));
    if (!lobby) throw new NotFoundException('Lobby not found');
    return getLobbyStandings(lobby);
  }

  @Post('lobbies/:id/match')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  ensureMatch(@Param('id') id: string, @Body() body: unknown) {
    return ensureMatch(this.context.competition(), this.context.audit(), requireEntityId(id), ensureMatchSchema.parse(body));
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id/match')
  matchByLobby(@Param('id') id: string) { return getMatchByLobby(this.context.competition(), requireEntityId(id)); }

  @Post(['lobbies/:id/import-osu-scores', 'lobbies/:id/import-scores'])
  @RequireStaffCapability(StaffCapability.ModifyScores)
  importScores(@Param('id') id: string, @Body() body: unknown) {
    const parsed = importScoresRequestSchema.parse(body);
    const hasGames = Boolean(parsed.match && parsed.games);
    const hasEvents = Boolean(parsed.match && parsed.events);
    const matchIdOnly = Boolean(
      (parsed.osuMatchId || parsed.osu_match_id) && !parsed.payload && !hasGames && !hasEvents,
    );
    const importInput = () => {
      if (hasGames) return { match: parsed.match, games: parsed.games };
      if (hasEvents) return { match: parsed.match, events: parsed.events };
      return {
        ...parsed,
        // link-only when explicitly requested, or match-id-only without a configured fetcher.
        linkOnly: parsed.linkOnly ?? (matchIdOnly && !osuMatchFetcher),
      };
    };
    const input = importInput();
    return importOsuScores(this.context.competition(), this.context.audit(), requireEntityId(id), input, undefined, osuMatchFetcher);
  }

  @Post('lobbies/:id/teams')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  addLobbyTeam(@Param('id') id: string, @Body() body: unknown) {
    const { team_id } = lobbyTeamMutationSchema.parse(body);
    return addLobbyTeamUseCase(
      this.context.competition(),
      this.context.audit(),
      requireEntityId(id),
      requireEntityId(team_id),
    );
  }

  @Delete('lobbies/:id/teams/:teamId')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  removeLobbyTeam(@Param('id') id: string, @Param('teamId') teamId: string) {
    return removeLobbyTeamUseCase(
      this.context.competition(),
      this.context.audit(),
      requireEntityId(id),
      requireEntityId(teamId),
    );
  }
}
