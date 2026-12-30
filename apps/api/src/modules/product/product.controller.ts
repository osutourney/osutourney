import { loadApiEnv } from '@osutourney/config';
import {
  Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  bulkAddRoundBeatmapsSchema,
  acceptWorkspaceInviteSchema,
  acceptWorkspaceOpenTokenSchema,
  addWorkspaceOsuBeatmapSchema,
  calendarQuerySchema,
  createScheduleRequestSchema,
  joinQualifierLobbySchema,
  peerAcceptScheduleRequestSchema,
  switchQualifierLobbySchema,
  createSheetMetaItemSchema,
  createStandaloneWorkspaceSchema,
  dateOverridesSchema,
  ensureEditionTeamWorkspaceSchema,
  ensureTeamSheetSchema,
  ensureTeamWorkspaceSchema,
  generateTeamSheetLineupsSchema,
  importTeamSheetScoresSchema,
  patchTeamSheetFieldSchema,
  patchTeamWorkspaceSchema,
  patchWorkspacePrepSchema,
  resolveScheduleRequestSchema,
  setTeamSheetReadersSchema,
  syncTeamSheetsSchema,
  teamUserSchema,
  setSheetEditorSchema,
  transferCaptainSchema,
  updateTeamIconSchema,
  updateWorkspaceIconSchema,
  updateWorkspaceRoundBeatmapSchema,
  upsertDayOverrideSchema,
  upsertTeamSheetCommentSchema,
  upsertTeamSheetComfortSchema,
  upsertTeamSheetLineupEntrySchema,
  upsertTeamSheetMarkSchema,
  upsertTeamSheetVoteSchema,
  upsertWorkspaceRoundSchema,
  upsertWorkspaceSheetSchema,
  upsertWeeklyAvailabilitySchema,
  upsertTeamSheetSchema,
  workspaceBeatmapSchema,
  workspaceInviteSchema,
} from '@osutourney/contracts/features';
import { createOsuMatchFetcher, resolveImportPayload } from '@osutourney/competition';
import { ProductService } from '@osutourney/product';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { StaffCapability } from '@osutourney/roster';
import { actingUserId } from '../../acting-user.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { TeamAccess } from './team-access.decorator.js';
import { TeamAccessGuard } from './team-access.guard.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

type AuthRequest = Request & { userId?: string };

const osuMatchFetcher = createOsuMatchFetcher(loadApiEnv());

/** Authenticated user id as a numeric entity id; 401 when the request carries no auth. */
function authUserId(request: AuthRequest): number {
  if (!request.userId) throw new UnauthorizedException('Authentication required');
  return requireUserId(request.userId);
}

@Controller('dashboard')
export class ProductController {
  constructor(private readonly service: ProductService) {}

  @TeamAccess({ from: 'team', source: { body: 'team_id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-sheets/ensure')
  ensureSheet(@Body() body: unknown) {
    const input = ensureTeamSheetSchema.parse(body);
    if (input.round_id) return this.service.ensureTeamSheetFromRound(input.team_id, input.round_id);
    return this.service.ensureTeamSheet(input.team_id, input.name);
  }
  @TeamAccess({ from: 'team', source: { body: 'team_id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-sheets/sync')
  syncSheets(@Body() body: unknown) {
    return this.service.syncTeamSheetsForTeam(syncTeamSheetsSchema.parse(body).team_id);
  }
  @TeamAccess({ from: 'team', source: { param: 'teamId' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Patch('teams/:teamId/sheets/:name')
  upsertSheet(@Param('teamId') teamId: string, @Param('name') name: string, @Body() body: unknown) {
    return this.service.upsertTeamSheet(requireEntityId(teamId), name, upsertTeamSheetSchema.parse(body));
  }
  @TeamAccess({ from: 'team', source: { param: 'teamId' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('teams/:teamId/sheets')
  listTeamSheets(@Param('teamId') teamId: string) { return this.service.listTeamSheets(requireEntityId(teamId)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('editions/:editionId/sheets')
  listEditionSheets(@Param('editionId') editionId: string) { return this.service.listEditionSheets(requireEntityId(editionId)); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id')
  getSheet(@Param('id') id: string) { return this.service.viewTeamSheet(requireEntityId(id)); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id/lineups')
  listLineups(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'lineup'); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id/comforts')
  listComforts(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'comforts'); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id/votes')
  listVotes(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'votes'); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id/marks')
  listMarks(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'marks'); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id/comments')
  listComments(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'comments'); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id/scores')
  listScores(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'scores'); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id/rounds')
  listSheetRounds(@Param('id') id: string) { return this.service.listSheetRounds(requireEntityId(id)); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-sheets/:id/rounds')
  createSheetRound(@Param('id') id: string, @Body() body: unknown) {
    return this.service.createSheetRound(requireEntityId(id), createSheetMetaItemSchema.parse(body ?? {}));
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-sheets/:id/beatmaps')
  listSheetBeatmaps(@Param('id') id: string) { return this.service.listSheetBeatmaps(requireEntityId(id)); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-sheets/:id/beatmaps')
  createSheetBeatmap(@Param('id') id: string, @Body() body: unknown) {
    return this.service.createSheetBeatmap(requireEntityId(id), createSheetMetaItemSchema.parse(body ?? {}));
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Patch('team-sheets/:id/field')
  patchSheetField(@Param('id') id: string, @Body() body: unknown) {
    const input = patchTeamSheetFieldSchema.parse(body);
    return this.service.patchSheetField(requireEntityId(id), input.field, input.value);
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Put('team-sheets/:id/votes')
  upsertVote(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetVote(requireEntityId(id), upsertTeamSheetVoteSchema.parse(body));
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Put('team-sheets/:id/marks')
  upsertMark(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetMark(requireEntityId(id), upsertTeamSheetMarkSchema.parse(body));
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Put('team-sheets/:id/comments')
  upsertComment(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetComment(requireEntityId(id), upsertTeamSheetCommentSchema.parse(body));
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Put('team-sheets/:id/comforts')
  upsertComfort(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetComfort(requireEntityId(id), upsertTeamSheetComfortSchema.parse(body));
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Put('team-sheets/:id/lineups')
  upsertLineup(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetLineupEntry(requireEntityId(id), upsertTeamSheetLineupEntrySchema.parse(body));
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'editor', staff: StaffCapability.ManageScopedRoster })
  @Post('team-sheets/:id/lineups/generate')
  generateLineups(@Param('id') id: string, @Body() body: unknown) {
    return this.service.generateLineups(requireEntityId(id), generateTeamSheetLineupsSchema.parse(body ?? {}));
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Patch('team-sheets/:id/readers')
  setReaders(@Param('id') id: string, @Body() body: unknown) {
    return this.service.setReaders(requireEntityId(id), setTeamSheetReadersSchema.parse(body).readers);
  }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Post('team-sheets/:id/join-link')
  joinLink(@Param('id') id: string) { return this.service.createJoinLink(requireEntityId(id)); }
  @TeamAccess({ from: 'sheet', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-sheets/:id/import-osu-scores')
  async importSheetScores(@Param('id') id: string, @Body() body: unknown) {
    const input = importTeamSheetScoresSchema.parse(body);
    const { payload, linked } = await resolveImportPayload(input, osuMatchFetcher);
    return this.service.importTeamSheetScores(requireEntityId(id), {
      payload,
      replace: input.replace,
      beatmapIds: input.beatmapIds,
      osuMatchUrl: linked?.osuLobbyUrl ?? null,
    });
  }

  @TeamAccess({ from: 'team', source: { body: 'team_id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-workspaces/ensure')
  ensureWorkspace(@Body() body: unknown) {
    const input = ensureTeamWorkspaceSchema.parse(body);
    return this.service.ensureWorkspace(input.team_id, input.slug);
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Patch('team-workspaces/:id')
  patchWorkspace(@Param('id') id: string, @Body() body: unknown) {
    return this.service.patchWorkspaceGeneral(requireEntityId(id), patchTeamWorkspaceSchema.parse(body));
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Patch('team-workspaces/:id/icon')
  updateWorkspaceIcon(@Param('id') id: string, @Body() body: unknown) {
    return this.service.updateWorkspaceIcon(requireEntityId(id), updateWorkspaceIconSchema.parse(body).iconUrl);
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-workspaces/:id/round-beatmaps')
  addRoundBeatmaps(@Param('id') id: string, @Body() body: unknown) {
    const input = bulkAddRoundBeatmapsSchema.parse(body);
    return this.service.bulkAddRoundBeatmaps(requireEntityId(id), input.round_id, input.beatmap_ids);
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ReadDashboard })
  @Get('team-workspaces/:id/invites')
  listInvites(@Param('id') id: string) { return this.service.listInvites(requireEntityId(id)); }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Post('team-workspaces/:id/invites')
  invite(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.createInvite(requireEntityId(id), {
      ...workspaceInviteSchema.parse(body),
      invited_by: actingUserId(request),
    });
  }
  @Post('team-workspaces/:id/invites/accept')
  acceptInvite(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.acceptInvite(requireEntityId(id), actingUserId(request, acceptWorkspaceInviteSchema.parse(body).user_id));
  }
  @Post('team-workspaces/:id/invites/decline')
  declineInvite(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.declineInvite(requireEntityId(id), actingUserId(request, acceptWorkspaceInviteSchema.parse(body).user_id));
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-workspaces/:id/rounds')
  rounds(@Param('id') id: string) { return this.service.listRounds(requireEntityId(id)); }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Patch('team-workspaces/:id/rounds')
  upsertRound(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertRound(requireEntityId(id), upsertWorkspaceRoundSchema.parse(body));
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Delete('team-workspaces/:id/rounds/:roundId')
  deleteRound(@Param('id') id: string, @Param('roundId') roundId: string) {
    return this.service.deleteRound(requireEntityId(id), requireEntityId(roundId));
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-workspaces/:id/rounds/:roundId/beatmaps')
  addBeatmap(@Param('id') id: string, @Param('roundId') roundId: string, @Body() body: unknown) {
    return this.service.addBeatmapToRound(requireEntityId(id), requireEntityId(roundId), workspaceBeatmapSchema.parse(body).beatmap_id);
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Post('team-workspaces/:id/rounds/:roundId/osu-beatmaps')
  addOsuBeatmap(@Param('id') id: string, @Param('roundId') roundId: string, @Body() body: unknown) {
    return this.service.addOsuBeatmapToRound(requireEntityId(id), requireEntityId(roundId), addWorkspaceOsuBeatmapSchema.parse(body));
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Patch('team-workspaces/:id/rounds/:roundId/beatmaps/:beatmapId')
  updateBeatmap(
    @Param('id') id: string,
    @Param('roundId') roundId: string,
    @Param('beatmapId') beatmapId: string,
    @Body() body: unknown,
  ) {
    return this.service.updateRoundBeatmap(requireEntityId(id), requireEntityId(roundId), requireEntityId(beatmapId), updateWorkspaceRoundBeatmapSchema.parse(body));
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Delete('team-workspaces/:id/rounds/:roundId/beatmaps/:beatmapId')
  removeBeatmap(
    @Param('id') id: string,
    @Param('roundId') roundId: string,
    @Param('beatmapId') beatmapId: string,
  ) {
    return this.service.removeBeatmapFromRound(requireEntityId(id), requireEntityId(roundId), requireEntityId(beatmapId));
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ManageScopedRoster, selfBodyField: 'user_id' })
  @Post('team-workspaces/:id/members/remove')
  removeMember(@Param('id') id: string, @Body() body: unknown) {
    return this.service.removeMember(requireEntityId(id), teamUserSchema.parse(body).user_id);
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Patch('team-workspaces/:id/prep')
  patchPrep(@Param('id') id: string, @Body() body: unknown) {
    return this.service.patchWorkspacePrep(requireEntityId(id), patchWorkspacePrepSchema.parse(body).prep);
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ReadDashboard })
  @Get('team-workspaces/:id/join-link')
  getJoinLink(@Param('id') id: string) { return this.service.getWorkspaceJoinLink(requireEntityId(id)); }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Post('team-workspaces/:id/join-link')
  createJoinLink(@Param('id') id: string) { return this.service.createWorkspaceJoinLink(requireEntityId(id)); }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Delete('team-workspaces/:id/join-link')
  revokeJoinLink(@Param('id') id: string) { return this.service.revokeWorkspaceJoinLink(requireEntityId(id)); }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-workspaces/:id/sheet')
  getWorkspaceSheet(@Param('id') id: string) { return this.service.getWorkspaceSheet(requireEntityId(id)); }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ManageScopedRoster })
  @Patch('team-workspaces/:id/sheet')
  upsertWorkspaceSheet(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertWorkspaceSheet(requireEntityId(id), upsertWorkspaceSheetSchema.parse(body));
  }

  @TeamAccess({ from: 'team', source: { param: 'teamId' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Patch('teams/:teamId/captain')
  transferCaptain(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.transferCaptain(requireEntityId(teamId), transferCaptainSchema.parse(body).user_id);
  }
  @TeamAccess({ from: 'team', source: { param: 'teamId' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Patch('teams/:teamId/editors')
  setSheetEditor(@Param('teamId') teamId: string, @Body() body: unknown) {
    const input = setSheetEditorSchema.parse(body);
    return this.service.setSheetEditor(requireEntityId(teamId), input.user_id, input.editor);
  }
  @TeamAccess({ from: 'team', source: { param: 'teamId' }, level: 'captain', staff: StaffCapability.ManageScopedRoster })
  @Patch('teams/:teamId/icon')
  updateIcon(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.updateTeamIcon(requireEntityId(teamId), updateTeamIconSchema.parse(body).iconUrl);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('schedule-requests')
  async listRequests(@Query('edition_id') editionId: string, @Query() query: Record<string, string>) {
    const rows = await this.service.listScheduleRequests(requireEntityId(editionId));
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['status', 'type', 'team_name', 'note'],
      filter: (row, record) => {
        if (record.status && String(row.status ?? '') !== record.status) return false;
        if (record.team && String(row.team_id ?? row.teamId ?? '') !== record.team) return false;
        return true;
      },
    });
  }
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  @Post('schedule-requests/:id/approve')
  approve(@Param('id') id: string, @Body() body: unknown) {
    return this.service.approveScheduleRequest(requireEntityId(id), resolveScheduleRequestSchema.parse(body ?? {}).resolution);
  }
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  @Post('schedule-requests/:id/reject')
  reject(@Param('id') id: string, @Body() body: unknown) {
    return this.service.rejectScheduleRequest(requireEntityId(id), resolveScheduleRequestSchema.parse(body ?? {}).resolution);
  }
}

@Controller('user')
export class UserProductController {
  constructor(
    private readonly service: ProductService,
    private readonly teamAccess: TeamAccessGuard,
  ) {}

  @Post('team-workspaces')
  @UseGuards(JwtAuthGuard)
  async workspace(@Req() request: AuthRequest, @Body() body: unknown) {
    const standalone = createStandaloneWorkspaceSchema.safeParse(body);
    if (standalone.success) {
      return this.service.createStandaloneWorkspace(
        authUserId(request),
        standalone.data,
      );
    }
    const input = ensureTeamWorkspaceSchema.parse(body);
    await this.teamAccess.authorize(
      { kind: 'team', id: input.team_id }, authUserId(request),
      { level: 'member', staff: StaffCapability.ManageScopedRoster },
    );
    return this.service.ensureWorkspace(input.team_id, input.slug);
  }
  @Get('team-workspaces')
  @UseGuards(JwtAuthGuard)
  async listOrGetWorkspace(
    @Req() request: AuthRequest,
    @Query('team_id') teamId?: string,
    @Query() query: Record<string, string> = {},
  ) {
    if (teamId) {
      const id = requireEntityId(teamId, 'Team');
      await this.teamAccess.authorize(
        { kind: 'team', id }, authUserId(request),
        { level: 'member', staff: StaffCapability.ReadDashboard },
      );
      return this.service.getWorkspaceByTeam(id);
    }
    const rows = await this.service.listMyWorkspaces(authUserId(request));
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name'],
      filter: (row, filters) => filters.standalone !== 'true' || row.standalone === true,
    });
  }
  @Post('team-workspaces/ensure-edition-team')
  @UseGuards(JwtAuthGuard)
  ensureEditionTeam(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = ensureEditionTeamWorkspaceSchema.parse(body);
    return this.service.ensureEditionTeamWorkspace(
      input.edition_id,
      authUserId(request),
    );
  }
  @TeamAccess({ from: 'workspace', source: { param: 'id' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('team-workspaces/:id')
  getWorkspaceById(@Param('id') id: string) { return this.service.getWorkspace(requireEntityId(id)); }
  @TeamAccess({ from: 'team', source: { param: 'teamId' }, level: 'member', staff: StaffCapability.ReadDashboard })
  @Get('teams/:teamId/availability-calendar')
  teamCalendar(@Param('teamId') teamId: string, @Query() query: unknown) {
    const input = calendarQuerySchema.parse({ ...(query as object), team_id: teamId });
    return this.service.teamCalendar({
      team_id: requireEntityId(teamId),
      from: input.from,
      to: input.to,
      viewTimezone: input.viewTimezone,
      teamSize: input.teamSize,
    });
  }
  @Get('users/me/availability')
  @UseGuards(JwtAuthGuard)
  myAvailability(@Req() request: AuthRequest, @Query('edition_id') editionId?: string) {
    const userId = authUserId(request);
    if (editionId) return this.service.getMine(userId, requireEntityId(editionId));
    return this.service.getGlobalOrLegacyMine(userId);
  }
  @Put('users/me/availability')
  @UseGuards(JwtAuthGuard)
  upsertMyAvailability(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = upsertWeeklyAvailabilitySchema.parse({
      ...(body as object),
      user_id: authUserId(request),
      edition_id: (body as { edition_id?: number | null })?.edition_id ?? null,
    });
    return this.service.upsertWeekly(input);
  }
  @Get('users/me/availability/calendar')
  @UseGuards(JwtAuthGuard)
  myAvailabilityCalendar(@Req() request: AuthRequest, @Query() query: unknown) {
    const input = calendarQuerySchema.parse(query);
    return this.service.myCalendar({
      edition_id: input.edition_id ?? null,
      user_id: authUserId(request),
      from: input.from,
      to: input.to,
      viewTimezone: input.viewTimezone,
    });
  }
  @Patch('users/me/availability/:id/date-overrides')
  @UseGuards(JwtAuthGuard)
  setMyDateOverrides(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.setDateOverrides(
      requireEntityId(id),
      authUserId(request),
      dateOverridesSchema.parse(body).overrides,
    );
  }
  @Put('users/me/availability/:id/date-overrides/:date')
  @UseGuards(JwtAuthGuard)
  upsertMyDayOverride(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Param('date') date: string,
    @Body() body: unknown,
  ) {
    return this.service.upsertDayOverride(
      requireEntityId(id),
      authUserId(request),
      upsertDayOverrideSchema.parse({ ...(body as object), date }),
    );
  }
  @Delete('users/me/availability/:id/date-overrides/:date')
  @UseGuards(JwtAuthGuard)
  deleteMyDayOverride(@Req() request: AuthRequest, @Param('id') id: string, @Param('date') date: string) {
    return this.service.deleteDayOverride(requireEntityId(id), authUserId(request), date);
  }
  @Get('schedule-requests')
  @UseGuards(JwtAuthGuard)
  listMyScheduleRequests(@Req() request: AuthRequest, @Query('edition_id') editionId: string) {
    return this.service.listScheduleRequestsForUser(requireEntityId(editionId, 'Edition'), authUserId(request));
  }
  @Post('schedule-requests')
  @UseGuards(JwtAuthGuard)
  async createMyScheduleRequest(@Req() request: AuthRequest, @Body() body: unknown) {
    const userId = authUserId(request);
    const input = createScheduleRequestSchema.parse({ ...(body as object), requested_by: userId });
    if (input.team_id != null) {
      await this.teamAccess.authorize(
        { kind: 'team', id: requireEntityId(input.team_id, 'Team') }, userId,
        { level: 'member', staff: StaffCapability.ManageScopedRoster },
      );
    }
    return this.service.createScheduleRequest(input);
  }
  @Post('schedule-requests/:id/peer-accept')
  @UseGuards(JwtAuthGuard)
  peerAcceptMyScheduleRequest(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    const note = peerAcceptScheduleRequestSchema.partial().parse(body ?? {}).note;
    return this.service.peerAcceptScheduleRequest(
      requireEntityId(id),
      authUserId(request),
      note,
    );
  }
  @Post('editions/:editionId/qualifier-lobbies/:lobbyId/join')
  @UseGuards(JwtAuthGuard)
  joinQualifierLobby(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Param('lobbyId') lobbyId: string,
    @Body() body: unknown,
  ) {
    const input = joinQualifierLobbySchema.parse(body ?? {});
    return this.service.joinQualifierLobbyDirect({
      edition_id: requireEntityId(editionId),
      lobby_id: requireEntityId(lobbyId),
      user_id: authUserId(request),
      team_id: input.team_id ?? null,
    });
  }
  @Post('editions/:editionId/qualifier-lobbies/:lobbyId/switch')
  @UseGuards(JwtAuthGuard)
  switchQualifierLobby(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Param('lobbyId') lobbyId: string,
    @Body() body: unknown,
  ) {
    const input = switchQualifierLobbySchema.parse(body ?? {});
    return this.service.switchQualifierLobbyDirect({
      edition_id: requireEntityId(editionId),
      lobby_id: requireEntityId(lobbyId),
      user_id: authUserId(request),
      team_id: input.team_id ?? null,
      from_lobby_id: input.from_lobby_id ?? null,
    });
  }
  @Post('team-workspaces/open-token/accept')
  @UseGuards(JwtAuthGuard)
  acceptOpenToken(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = acceptWorkspaceOpenTokenSchema.parse(body);
    return this.service.acceptWorkspaceOpenToken(input.token, authUserId(request));
  }
}
