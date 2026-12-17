import {
  Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  bulkAddRoundBeatmapsSchema,
  acceptWorkspaceInviteSchema,
  acceptWorkspaceOpenTokenSchema,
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
  linkWorkspaceEditionSchema,
  resolveScheduleRequestSchema,
  setTeamSheetReadersSchema,
  syncTeamSheetsSchema,
  teamUserSchema,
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
  upsertAvailabilitySchema,
  upsertTeamSheetSchema,
  workspaceBeatmapSchema,
  workspaceInviteSchema,
} from '@osutourney/contracts';
import { createOsuMatchFetcher, resolveImportPayload } from '@osutourney/competition';
import { ProductService } from '@osutourney/product';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

type AuthRequest = Request & { userId?: string };

const osuMatchFetcher = createOsuMatchFetcher();

function authUserId(request: AuthRequest): string {
  if (!request.userId) throw new UnauthorizedException('Authentication required');
  return request.userId;
}

function sheetIdFromBody(body: unknown): string {
  const parsed = body as { teamSheetId?: string; team_sheet_id?: string; sheetId?: string };
  const id = parsed.team_sheet_id ?? parsed.teamSheetId ?? parsed.sheetId;
  if (!id) throw new Error('team_sheet_id is required');
  return id;
}

@Controller(['product', 'dashboard'])
export class ProductController {
  constructor(private readonly service: ProductService) {}

  @Post('team-sheets/ensure')
  ensureSheet(@Body() body: unknown) {
    const input = ensureTeamSheetSchema.parse(body);
    if (input.round_id) return this.service.ensureTeamSheetFromRound(input.team_id, input.round_id);
    return this.service.ensureTeamSheet(input.team_id, input.name);
  }
  @Post('team-sheets/sync')
  syncSheets(@Body() body: unknown) {
    return this.service.syncTeamSheetsForTeam(syncTeamSheetsSchema.parse(body).team_id);
  }
  @Patch('teams/:teamId/sheets/:name')
  upsertSheet(@Param('teamId') teamId: string, @Param('name') name: string, @Body() body: unknown) {
    return this.service.upsertTeamSheet(requireEntityId(teamId), name, upsertTeamSheetSchema.parse(body));
  }
  @Get('teams/:teamId/sheets')
  listTeamSheets(@Param('teamId') teamId: string) { return this.service.listTeamSheets(requireEntityId(teamId)); }
  @Get('editions/:editionId/sheets')
  listEditionSheets(@Param('editionId') editionId: string) { return this.service.listEditionSheets(requireEntityId(editionId)); }
  @Get('team-sheets/:id')
  getSheet(@Param('id') id: string) { return this.service.getTeamSheet(requireEntityId(id)); }
  @Get('team-sheets/:id/lineups')
  listLineups(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'lineup'); }
  @Get('team-sheets/:id/comforts')
  listComforts(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'comforts'); }
  @Get('team-sheets/:id/votes')
  listVotes(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'votes'); }
  @Get('team-sheets/:id/marks')
  listMarks(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'marks'); }
  @Get('team-sheets/:id/comments')
  listComments(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'comments'); }
  @Get('team-sheets/:id/scores')
  listScores(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'scores'); }
  @Get('team-sheets/:id/rounds')
  listSheetRounds(@Param('id') id: string) { return this.service.listSheetRounds(requireEntityId(id)); }
  @Post('team-sheets/:id/rounds')
  createSheetRound(@Param('id') id: string, @Body() body: unknown) {
    return this.service.createSheetRound(requireEntityId(id), createSheetMetaItemSchema.parse(body ?? {}));
  }
  @Get('team-sheets/:id/beatmaps')
  listSheetBeatmaps(@Param('id') id: string) { return this.service.listSheetBeatmaps(requireEntityId(id)); }
  @Post('team-sheets/:id/beatmaps')
  createSheetBeatmap(@Param('id') id: string, @Body() body: unknown) {
    return this.service.createSheetBeatmap(requireEntityId(id), createSheetMetaItemSchema.parse(body ?? {}));
  }
  @Patch('team-sheets/:id/field')
  patchSheetField(@Param('id') id: string, @Body() body: unknown) {
    const input = patchTeamSheetFieldSchema.parse(body);
    return this.service.patchSheetField(requireEntityId(id), input.field, input.value);
  }
  @Put('team-sheets/:id/votes')
  upsertVote(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetVote(requireEntityId(id), upsertTeamSheetVoteSchema.parse(body));
  }
  @Put('team-sheets/:id/marks')
  upsertMark(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetMark(requireEntityId(id), upsertTeamSheetMarkSchema.parse(body));
  }
  @Put('team-sheets/:id/comments')
  upsertComment(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetComment(requireEntityId(id), upsertTeamSheetCommentSchema.parse(body));
  }
  @Put('team-sheets/:id/comforts')
  upsertComfort(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetComfort(requireEntityId(id), upsertTeamSheetComfortSchema.parse(body));
  }
  @Put('team-sheets/:id/lineups')
  upsertLineup(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertSheetLineupEntry(requireEntityId(id), upsertTeamSheetLineupEntrySchema.parse(body));
  }
  @Post('team-sheets/:id/lineups/generate')
  generateLineups(@Param('id') id: string, @Body() body: unknown) {
    return this.service.generateLineups(requireEntityId(id), generateTeamSheetLineupsSchema.parse(body ?? {}));
  }
  @Patch('team-sheets/:id/readers')
  setReaders(@Param('id') id: string, @Body() body: unknown) {
    return this.service.setReaders(requireEntityId(id), setTeamSheetReadersSchema.parse(body).readers);
  }
  @Post('team-sheets/:id/join-link')
  joinLink(@Param('id') id: string) { return this.service.createJoinLink(requireEntityId(id)); }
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

  @Post('team-workspaces/ensure')
  ensureWorkspace(@Body() body: unknown) {
    const input = ensureTeamWorkspaceSchema.parse(body);
    return this.service.ensureWorkspace(input.team_id, input.slug);
  }
  @Get('team-workspaces/:id')
  getWorkspace(@Param('id') id: string) { return this.service.getWorkspace(requireEntityId(id)); }
  @Patch('team-workspaces/:id')
  patchWorkspace(@Param('id') id: string, @Body() body: unknown) {
    return this.service.patchWorkspaceGeneral(requireEntityId(id), patchTeamWorkspaceSchema.parse(body));
  }
  @Patch('team-workspaces/:id/icon')
  updateWorkspaceIcon(@Param('id') id: string, @Body() body: unknown) {
    return this.service.updateWorkspaceIcon(requireEntityId(id), updateWorkspaceIconSchema.parse(body).iconUrl);
  }
  @Post('team-workspaces/:id/round-beatmaps')
  addRoundBeatmaps(@Param('id') id: string, @Body() body: unknown) {
    const input = bulkAddRoundBeatmapsSchema.parse(body);
    return this.service.bulkAddRoundBeatmaps(requireEntityId(id), input.round_id, input.beatmap_ids);
  }
  @Get('team-workspaces/:id/invites')
  listInvites(@Param('id') id: string) { return this.service.listInvites(requireEntityId(id)); }
  @Post('team-workspaces/:id/invites')
  invite(@Param('id') id: string, @Body() body: unknown) {
    return this.service.createInvite(requireEntityId(id), workspaceInviteSchema.parse(body));
  }
  @Post('team-workspaces/open-token/accept')
  acceptOpenToken(@Body() body: unknown) {
    const input = acceptWorkspaceOpenTokenSchema.parse(body);
    if (!input.user_id) throw new Error('user_id is required');
    return this.service.acceptWorkspaceOpenToken(input.token, input.user_id);
  }
  @Post('team-workspaces/:id/invites/accept')
  acceptInvite(@Param('id') id: string, @Body() body: unknown) {
    return this.service.acceptInvite(requireEntityId(id), acceptWorkspaceInviteSchema.parse(body).user_id);
  }
  @Post('team-workspaces/:id/invites/decline')
  declineInvite(@Param('id') id: string, @Body() body: unknown) {
    return this.service.declineInvite(requireEntityId(id), acceptWorkspaceInviteSchema.parse(body).user_id);
  }
  @Get('team-workspaces/:id/rounds')
  rounds(@Param('id') id: string) { return this.service.listRounds(requireEntityId(id)); }
  @Patch('team-workspaces/:id/rounds')
  upsertRound(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertRound(requireEntityId(id), upsertWorkspaceRoundSchema.parse(body));
  }
  @Delete('team-workspaces/:id/rounds/:roundId')
  deleteRound(@Param('id') id: string, @Param('roundId') roundId: string) {
    return this.service.deleteRound(requireEntityId(id), requireEntityId(roundId));
  }
  @Post('team-workspaces/:id/rounds/:roundId/beatmaps')
  addBeatmap(@Param('id') id: string, @Param('roundId') roundId: string, @Body() body: unknown) {
    return this.service.addBeatmapToRound(requireEntityId(id), requireEntityId(roundId), workspaceBeatmapSchema.parse(body).beatmap_id);
  }
  @Patch('team-workspaces/:id/rounds/:roundId/beatmaps/:beatmapId')
  updateBeatmap(
    @Param('id') id: string,
    @Param('roundId') roundId: string,
    @Param('beatmapId') beatmapId: string,
    @Body() body: unknown,
  ) {
    return this.service.updateRoundBeatmap(requireEntityId(id), requireEntityId(roundId), requireEntityId(beatmapId), updateWorkspaceRoundBeatmapSchema.parse(body));
  }
  @Delete('team-workspaces/:id/rounds/:roundId/beatmaps/:beatmapId')
  removeBeatmap(
    @Param('id') id: string,
    @Param('roundId') roundId: string,
    @Param('beatmapId') beatmapId: string,
  ) {
    return this.service.removeBeatmapFromRound(requireEntityId(id), requireEntityId(roundId), requireEntityId(beatmapId));
  }
  @Post('team-workspaces/:id/members/remove')
  removeMember(@Param('id') id: string, @Body() body: unknown) {
    return this.service.removeMember(requireEntityId(id), teamUserSchema.parse(body).user_id);
  }
  @Patch('team-workspaces/:id/edition')
  linkEdition(@Param('id') id: string, @Body() body: unknown) {
    return this.service.linkEdition(requireEntityId(id), linkWorkspaceEditionSchema.parse(body).edition_id);
  }
  @Patch('team-workspaces/:id/prep')
  patchPrep(@Param('id') id: string, @Body() body: unknown) {
    return this.service.patchWorkspacePrep(requireEntityId(id), patchWorkspacePrepSchema.parse(body).prep);
  }
  @Get('team-workspaces/:id/join-link')
  getJoinLink(@Param('id') id: string) { return this.service.getWorkspaceJoinLink(requireEntityId(id)); }
  @Post('team-workspaces/:id/join-link')
  createJoinLink(@Param('id') id: string) { return this.service.createWorkspaceJoinLink(requireEntityId(id)); }
  @Delete('team-workspaces/:id/join-link')
  revokeJoinLink(@Param('id') id: string) { return this.service.revokeWorkspaceJoinLink(requireEntityId(id)); }
  @Get('team-workspaces/:id/sheet')
  getWorkspaceSheet(@Param('id') id: string) { return this.service.getWorkspaceSheet(requireEntityId(id)); }
  @Patch('team-workspaces/:id/sheet')
  upsertWorkspaceSheet(@Param('id') id: string, @Body() body: unknown) {
    return this.service.upsertWorkspaceSheet(requireEntityId(id), upsertWorkspaceSheetSchema.parse(body));
  }

  @Post('teams/:teamId/leave')
  leaveTeam(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.leaveTeam(requireEntityId(teamId), teamUserSchema.parse(body).user_id);
  }
  @Post('teams/:teamId/kick')
  kickMember(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.kickMember(requireEntityId(teamId), teamUserSchema.parse(body).user_id);
  }
  @Patch('teams/:teamId/captain')
  transferCaptain(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.transferCaptain(requireEntityId(teamId), transferCaptainSchema.parse(body).user_id);
  }
  @Patch('teams/:teamId/icon')
  updateIcon(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.updateTeamIcon(requireEntityId(teamId), updateTeamIconSchema.parse(body).iconUrl);
  }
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

  @Post('availability')
  upsertAvailability(@Body() body: unknown) {
    return this.service.upsertAvailability(upsertAvailabilitySchema.parse(body));
  }
  @Put('availability/weekly')
  upsertWeekly(@Body() body: unknown) {
    return this.service.upsertWeekly(upsertWeeklyAvailabilitySchema.parse(body));
  }
  @Get('availability/mine')
  getMine(@Query('edition_id') editionId: string | undefined, @Query('user_id') userId: string) {
    return this.service.getMine(
      requireUserId(userId),
      editionId ? requireEntityId(editionId) : null,
    );
  }
  @Get('availability/calendar')
  myCalendar(@Query() query: unknown) {
    const input = calendarQuerySchema.parse(query);
    if (!input.edition_id || !input.user_id) throw new Error('edition_id and user_id are required');
    return this.service.myCalendar({
      edition_id: input.edition_id,
      user_id: input.user_id,
      from: input.from,
      to: input.to,
      viewTimezone: input.viewTimezone,
    });
  }
  @Patch('availability/:id/date-overrides')
  setOverrides(@Param('id') id: string, @Body() body: unknown) {
    return this.service.setDateOverrides(requireEntityId(id), dateOverridesSchema.parse(body).overrides);
  }
  @Put('availability/:id/date-overrides/:date')
  upsertDayOverride(@Param('id') id: string, @Param('date') date: string, @Body() body: unknown) {
    return this.service.upsertDayOverride(requireEntityId(id), upsertDayOverrideSchema.parse({ ...(body as object), date }));
  }
  @Delete('availability/:id/date-overrides/:date')
  deleteDayOverride(@Param('id') id: string, @Param('date') date: string) {
    return this.service.deleteDayOverride(requireEntityId(id), date);
  }

  @Post('schedule-requests')
  createRequest(@Body() body: unknown) {
    return this.service.createScheduleRequest(createScheduleRequestSchema.parse(body));
  }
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
  @Post('schedule-requests/:id/peer-accept')
  peerAccept(@Param('id') id: string, @Body() body: unknown) {
    const input = peerAcceptScheduleRequestSchema.parse(body ?? {});
    return this.service.peerAcceptScheduleRequest(requireEntityId(id), requireEntityId(String(input.accepted_by)), input.note);
  }
  @Post('schedule-requests/:id/approve')
  approve(@Param('id') id: string, @Body() body: unknown) {
    return this.service.approveScheduleRequest(requireEntityId(id), resolveScheduleRequestSchema.parse(body ?? {}).resolution);
  }
  @Post('schedule-requests/:id/reject')
  reject(@Param('id') id: string, @Body() body: unknown) {
    return this.service.rejectScheduleRequest(requireEntityId(id), resolveScheduleRequestSchema.parse(body ?? {}).resolution);
  }
}

@Controller('user')
export class UserProductController {
  constructor(private readonly service: ProductService) {}

  @Get('team-sheets')
  sheets(@Query('team_id') teamId: string) { return this.service.listTeamSheets(requireEntityId(teamId)); }
  @Post('team-sheets')
  sheet(@Body() body: unknown) {
    const input = ensureTeamSheetSchema.parse(body);
    return this.service.ensureTeamSheet(input.team_id, input.name);
  }
  @Get('team-sheets/:id')
  getSheet(@Param('id') id: string) { return this.service.getTeamSheet(requireEntityId(id)); }
  @Get('team-sheets/:id/lineups')
  listLineups(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'lineup'); }
  @Get('team-sheets/:id/comforts')
  listComforts(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'comforts'); }
  @Get('team-sheets/:id/votes')
  listVotes(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'votes'); }
  @Get('team-sheets/:id/marks')
  listMarks(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'marks'); }
  @Get('team-sheets/:id/comments')
  listComments(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'comments'); }
  @Get('team-sheets/:id/scores')
  listScores(@Param('id') id: string) { return this.service.getSheetField(requireEntityId(id), 'scores'); }
  @Patch('team-sheets/:id/field')
  patchSheetField(@Param('id') id: string, @Body() body: unknown) {
    const input = patchTeamSheetFieldSchema.parse(body);
    return this.service.patchSheetField(requireEntityId(id), input.field, input.value);
  }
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
  @Put('team-sheets/lineups')
  upsertLineupBody(@Body() body: unknown) {
    return this.service.upsertSheetLineupEntry(requireEntityId(sheetIdFromBody(body)), upsertTeamSheetLineupEntrySchema.parse(body));
  }
  @Put('team-sheets/comforts')
  upsertComfortBody(@Body() body: unknown) {
    return this.service.upsertSheetComfort(requireEntityId(sheetIdFromBody(body)), upsertTeamSheetComfortSchema.parse(body));
  }
  @Put('team-sheets/votes')
  upsertVoteBody(@Body() body: unknown) {
    return this.service.upsertSheetVote(requireEntityId(sheetIdFromBody(body)), upsertTeamSheetVoteSchema.parse(body));
  }
  @Put('team-sheets/marks')
  upsertMarkBody(@Body() body: unknown) {
    return this.service.upsertSheetMark(requireEntityId(sheetIdFromBody(body)), upsertTeamSheetMarkSchema.parse(body));
  }
  @Put('team-sheets/comments')
  upsertCommentBody(@Body() body: unknown) {
    return this.service.upsertSheetComment(requireEntityId(sheetIdFromBody(body)), upsertTeamSheetCommentSchema.parse(body));
  }
  @Post('team-workspaces')
  @UseGuards(JwtAuthGuard)
  workspace(@Req() request: AuthRequest, @Body() body: unknown) {
    const standalone = createStandaloneWorkspaceSchema.safeParse(body);
    if (standalone.success) {
      return this.service.createStandaloneWorkspace(
        requireUserId(authUserId(request)),
        standalone.data,
      );
    }
    const input = ensureTeamWorkspaceSchema.parse(body);
    return this.service.ensureWorkspace(input.team_id, input.slug);
  }
  @Get('team-workspaces')
  @UseGuards(JwtAuthGuard)
  async listOrGetWorkspace(
    @Req() request: AuthRequest,
    @Query('team_id') teamId?: string,
    @Query() query: Record<string, string> = {},
  ) {
    if (teamId) return this.service.getWorkspaceByTeam(requireEntityId(teamId));
    const rows = await this.service.listMyWorkspaces(requireUserId(authUserId(request)));
    return respondList(rows as Array<Record<string, unknown>>, query, { keys: ['name'] });
  }
  @Post('team-workspaces/ensure-edition-team')
  @UseGuards(JwtAuthGuard)
  ensureEditionTeam(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = ensureEditionTeamWorkspaceSchema.parse(body);
    return this.service.ensureEditionTeamWorkspace(
      input.edition_id,
      requireUserId(authUserId(request)),
    );
  }
  @Get('team-workspaces/:id')
  getWorkspaceById(@Param('id') id: string) { return this.service.getWorkspace(requireEntityId(id)); }
  @Patch('team-workspaces/:id')
  patchWorkspace(@Param('id') id: string, @Body() body: unknown) {
    return this.service.patchWorkspaceGeneral(requireEntityId(id), patchTeamWorkspaceSchema.parse(body));
  }
  @Patch('team-workspaces/:id/icon')
  updateWorkspaceIcon(@Param('id') id: string, @Body() body: unknown) {
    return this.service.updateWorkspaceIcon(requireEntityId(id), updateWorkspaceIconSchema.parse(body).iconUrl);
  }
  @Post('teams/:teamId/leave')
  leaveTeam(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.leaveTeam(requireEntityId(teamId), teamUserSchema.parse(body).user_id);
  }
  @Post('teams/:teamId/kick')
  kickMember(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.kickMember(requireEntityId(teamId), teamUserSchema.parse(body).user_id);
  }
  @Patch('teams/:teamId/captain')
  transferCaptain(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.transferCaptain(requireEntityId(teamId), transferCaptainSchema.parse(body).user_id);
  }
  @Patch('teams/:teamId/icon')
  updateIcon(@Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.updateTeamIcon(requireEntityId(teamId), updateTeamIconSchema.parse(body).iconUrl);
  }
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
    const userId = requireUserId(authUserId(request));
    if (editionId) return this.service.getMine(userId, requireEntityId(editionId));
    return this.service.getGlobalOrLegacyMine(userId);
  }
  @Put('users/me/availability')
  @UseGuards(JwtAuthGuard)
  upsertMyAvailability(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = upsertWeeklyAvailabilitySchema.parse({
      ...(body as object),
      user_id: requireUserId(authUserId(request)),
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
      user_id: requireUserId(authUserId(request)),
      from: input.from,
      to: input.to,
      viewTimezone: input.viewTimezone,
    });
  }
  @Get('schedule-requests')
  @UseGuards(JwtAuthGuard)
  listMyScheduleRequests(@Query('edition_id') editionId: string) {
    return this.service.listScheduleRequests(requireEntityId(editionId));
  }
  @Post('schedule-requests')
  @UseGuards(JwtAuthGuard)
  createMyScheduleRequest(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.createScheduleRequest(createScheduleRequestSchema.parse({
      ...(body as object),
      requested_by: requireUserId(authUserId(request)),
    }));
  }
  @Post('schedule-requests/:id/peer-accept')
  @UseGuards(JwtAuthGuard)
  peerAcceptMyScheduleRequest(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    const note = peerAcceptScheduleRequestSchema.partial().parse(body ?? {}).note;
    return this.service.peerAcceptScheduleRequest(
      requireEntityId(id),
      requireUserId(authUserId(request)),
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
      user_id: requireUserId(authUserId(request)),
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
      user_id: requireUserId(authUserId(request)),
      team_id: input.team_id ?? null,
      from_lobby_id: input.from_lobby_id ?? null,
    });
  }
  @Post('team-workspaces/open-token/accept')
  @UseGuards(JwtAuthGuard)
  acceptOpenToken(@Req() request: AuthRequest, @Body() body: unknown) {
    const input = acceptWorkspaceOpenTokenSchema.parse(body);
    return this.service.acceptWorkspaceOpenToken(input.token, requireUserId(authUserId(request)));
  }
  @Post('team-sheets/:id/lineups/generate')
  generateLineups(@Param('id') id: string, @Body() body: unknown) {
    return this.service.generateLineups(requireEntityId(id), generateTeamSheetLineupsSchema.parse(body ?? {}));
  }
  @Post('team-sheets/ensure')
  ensureSheet(@Body() body: unknown) {
    const input = ensureTeamSheetSchema.parse(body);
    if (input.round_id) return this.service.ensureTeamSheetFromRound(input.team_id, input.round_id);
    return this.service.ensureTeamSheet(input.team_id, input.name);
  }
  @Post('team-sheets/sync')
  syncSheets(@Body() body: unknown) {
    return this.service.syncTeamSheetsForTeam(syncTeamSheetsSchema.parse(body).team_id);
  }
}
