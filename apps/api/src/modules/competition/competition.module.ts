import {
  Body, Controller, Delete, ForbiddenException, Get, Inject, Module, NotFoundException, Param, Patch, Post, Query,
  ServiceUnavailableException, BadRequestException, Req,
} from '@nestjs/common';
import { createAuditWriter } from '@osutourney/audit';
import { BillingService } from '@osutourney/billing';
import {
  createBanchoAffinityStore,
  createQueuedBanchoInvitePort,
  enqueueBanchoAddref,
  enqueueRefereeDispatch,
  enqueueToLiveReferee,
  enqueueToLobbyOwner,
  reclaimLobbyToDispatch,
} from '@osutourney/bancho-bot';
import { loadEnv } from '@osutourney/config';
import {
  getRefereeClientReleasesCatalog,
  getRefereeDesktopPolicy,
} from '../../lib/referee-releases.service.js';
import { banchoLimitForEdition, assertEditionDonorAccess } from '../../billing-gates.js';
import {
  advanceBracketNodeSchema, assignLobbyRoleSchema, autoScheduleBodySchema, banchoAddrefSchema, banchoFailoverSchema,
  banchoInviteSchema, bracketNodeForfeitSchema, patchBracketNodeSchema,
  createBracketNodeSchema, createBracketSchema, createLobbySchema, createRefereeReleaseSchema,
  createRoundSchema, draftMapActionSchema, draftPlaySchema, draftRollSchema, draftScoreSchema,
  confirmSeriesMapSchema, draftRollChoiceSchema, patchMatchMetaSchema, draftSidesSchema, seriesTiebreakerSchema, startSeriesDraftSchema, ensureMatchSchema, ensureNodeLobbiesBodySchema, generateBracketBodySchema,
  generateQualifierLobbiesBodySchema, importScoresRequestSchema, finalizeGroupStageSchema, finalizeQualifierRoundSchema, groupDrawSchema,
  lobbyAutorefereeSchema, lobbyForfeitSchema, lobbyRoleSchema, lobbyTeamMutationSchema,
  patchPlayerScoreOverrideSchema,
  QUEUE_NAMES, scheduleLobbySchema, startDraftSchema, updateBracketSchema, updateLobbySchema,
  updateMatchSchema, updateRefereeReleaseSchema, updateRoundSchema, upsertMatchScoreSchema,
  upsertPlayerScoreSchema, upsertTeamScoreSchema,
} from '@osutourney/contracts';
import { createRedisConnection } from '@osutourney/queue';
import { divisions, phases, players, rounds, users, type Database } from '@osutourney/database';
import {
  addLobbyTeam as addLobbyTeamUseCase,
  advanceNodeWithResult, assertBanchoAddref, assertBanchoFailover, assertBanchoInvite, assignLobbyRole,
  clearLobbyRole,
  clearLobbyRoles, closeLobby, closeLobbyAndAdvance, createBracket, createBracketNode, createLobby, patchBracketNode,
  removeLobbyTeam as removeLobbyTeamUseCase,
  createOsuMatchFetcher, createRefereeRelease, createRound, deleteBracket, deleteLobby, deleteRound,
  ensureBracketNodeLobbies, ensureEditionRounds, generateEditionBracket, refreshEditionCompetition,
  applySeriesDraftAction, chooseLobbyDraft, chooseSeriesDraft, confirmSeriesMapWinner, finalizeSeries, getSeriesDraft,
  importSeriesScores, patchMatchMeta, rollSeriesDraft, setSeriesTiebreaker, startSeriesDraft, undoSeriesDraft,
  draftLobbyAction, draftPlayResult, skipLobbyDraftStep, DrizzleBracketRepository, DrizzleCompetitionRepository,
  DrizzleRoundRepository, ensureMatch, forfeitNodeWithResult, forfeitLobby, getBracket, getLobby,
  getLobbyAutorefSnapshot, getLobbyDraft, getLobbyStandings, getMatch, getMatchByLobby, getMatchCorrections, getRound,
  importOsuScores, joinLobbyStaff, leaveLobbyStaff,
  listBracketsByDivision, listLobbies, listMatches, listMatchScores,
  listRefereeReleases, listRoundsByDivision, listRoundsByEdition, listTeamScores,
  finalizeGroupStage, finalizeQualifierRound, getGroupStage, lockLobbyScores, setGroupDraw,
  patchLobbyDraftScore,
  patchLobbyDraftSides, patchPlayerScoreOverride, publishRefereeRelease, readDraftFromResult, rollLobbyDraft, runAutoSchedule, scheduleLobby,
  scheduleMatch, setLobbyAutorefereeEnabled, setLobbyDraftMode, startLobbyDraft,
  undoLobbyDraft, unlockLobbyScores, updateBracket, updateLobby, updateMatch, updateRefereeRelease,
  updateRound, upsertMatchScore, upsertPlayerScore, upsertTeamScore,
} from '@osutourney/competition';
import { createQueuePool } from '@osutourney/queue';
import { createLogger } from '@osutourney/observability';
import { RosterService, StaffCapability } from '@osutourney/roster';
import { eq, inArray, sql } from 'drizzle-orm';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { loadDraftLocks } from './draft-locks.js';
import { lobbiesOfMatches, matchesStaffedBy } from './match-lobbies.js';
import { inActiveRounds, publicMatches, publicRounds } from './site-rounds.js';
import { buildSiteBracketsBundle } from './build-site-brackets-bundle.js';
import { actingUserId } from '../../acting-user.js';
import { IdentityModule, type AuthRequest } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { RosterModule } from '../roster/roster.module.js';
import { entityIdFromQuery, requireEntityId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

const osuMatchFetcher = createOsuMatchFetcher();
const banchoEnv = loadEnv();
const banchoQueues = createQueuePool(banchoEnv.REDIS_URL);
const banchoIrcQueue = banchoQueues.get(QUEUE_NAMES.banchoIrcCommands);
const banchoDispatchQueue = banchoQueues.get(QUEUE_NAMES.banchoLobbyDispatch);
const banchoRedis = createRedisConnection(banchoEnv.REDIS_URL);
const banchoAffinity = createBanchoAffinityStore(banchoRedis);
const banchoCapacityExceeded = (maxConcurrent: number) => new ForbiddenException({
  message: 'bancho_capacity_exceeded',
  error: 'BANCHO_CAPACITY_EXCEEDED',
  maxConcurrent,
  hint: maxConcurrent <= 1
    ? 'Free Autoreferee allows 1 simultaneous lobby. Donate to raise the limit.'
    : 'Bancho lobby capacity exceeded for this IRC account',
});
const competitionLog = createLogger('api:competition', banchoEnv.LOG_LEVEL);

async function dispatchToAutorefereeIfAuto(
  competition: { getMatchByLobby(lobbyId: number): Promise<{ result?: unknown } | undefined> },
  lobbyId: number,
  action: Record<string, unknown>,
): Promise<{ dispatched: boolean; reason?: string }> {
  const match = await competition.getMatchByLobby(lobbyId);
  const draft = readDraftFromResult(match?.result);
  if (draft?.mode !== 'auto') return { dispatched: false, reason: 'not_auto' };
  try {
    const { workerId } = await enqueueRefereeDispatch(banchoQueues.get, banchoAffinity, lobbyId, action);
    return workerId ? { dispatched: true } : { dispatched: false, reason: 'no_live_referee' };
  } catch (error) {
    // Dashboard DB mutation may already be applied; never silent.
    competitionLog.warn('referee_dispatch.enqueue_failed', {
      lobbyId,
      actionType: typeof action.type === 'string' ? action.type : undefined,
      error: String(error),
    });
    return { dispatched: false, reason: 'enqueue_failed' };
  }
}

@Controller('dashboard/competition')
class CompetitionDashboardController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly roster: RosterService,
    private readonly billing: BillingService,
  ) {}
  private rounds() { return new DrizzleRoundRepository(this.dbRead, this.dbWrite); }
  private brackets() { return new DrizzleBracketRepository(this.dbRead, this.dbWrite); }
  private competition() { return new DrizzleCompetitionRepository(this.dbRead, this.dbWrite); }
  private audit() { return createAuditWriter(this.dbWrite); }
  /** Edition of a round whether it hangs from a division (V1) or a legacy phase. */
  private async findEditionIdForRound(roundId: number): Promise<number | null> {
    const [row] = await this.dbRead.select({ edition_id: sql<number | null>`coalesce(${divisions.edition_id}, ${phases.edition_id})` })
      .from(rounds)
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .where(eq(rounds.id, roundId))
      .limit(1);
    return row?.edition_id ?? null;
  }
  /** Rounds drive statuses and brackets: any change here refreshes both, never failing the request. */
  private async refreshCompetition(editionId: number | null) {
    if (editionId == null) return;
    try {
      await refreshEditionCompetition(this.dbRead, this.dbWrite, this.audit(), editionId);
    } catch (error) {
      competitionLog.warn('competition.refresh_failed', { editionId, error: String(error) });
    }
  }
  private async editionIdForRound(roundId: number): Promise<number> {
    const [row] = await this.dbRead.select({ edition_id: divisions.edition_id })
      .from(rounds)
      .innerJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(eq(rounds.id, roundId))
      .limit(1);
    if (!row?.edition_id) throw new NotFoundException('Round not found');
    return row.edition_id;
  }
  private screening() {
    return {
      getPlayer: async (playerId: number) => {
        const [row] = await this.dbRead.select({
          id: players.id,
          status: players.status,
          edition_id: players.edition_id,
          osuId: users.osuId,
        }).from(players)
          .innerJoin(users, eq(players.user_id, users.id))
          .where(eq(players.id, playerId))
          .limit(1);
        return row
          ? { id: row.id, status: row.status, edition_id: row.edition_id, osu_id: row.osuId }
          : undefined;
      },
    };
  }

  @Post('rounds')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async createRound(@Body() body: unknown) {
    const created = await createRound(this.rounds(), this.audit(), createRoundSchema.parse(body)) as { id?: number } | undefined;
    if (created?.id != null) await this.refreshCompetition(await this.findEditionIdForRound(created.id));
    return created;
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('rounds/:id')
  getRound(@Param('id') id: string) { return getRound(this.rounds(), requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('rounds')
  async listRounds(
    @Query('editionId') editionId?: string,
    @Query('divisionId') divisionId?: string,
    @Query() query: Record<string, string> = {},
  ) {
    const division = entityIdFromQuery(divisionId);
    const edition = entityIdFromQuery(editionId);
    if (!division && !edition) throw new BadRequestException('editionId or divisionId is required');
    const rows = division
      ? await listRoundsByDivision(this.rounds(), division)
      : await listRoundsByEdition(this.rounds(), edition!);
    const statusOf = (row: Record<string, unknown>) => {
      const settings = row.settings && typeof row.settings === 'object' ? row.settings as { status?: unknown } : {};
      return String(row.status ?? settings.status ?? '');
    };
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'status'],
      filter: (row, record) => {
        if (record.status && statusOf(row) !== record.status) return false;
        const owner = row.division_id ?? row.divisionId;
        if (record.division && (owner == null ? '__none__' : String(owner)) !== record.division) return false;
        return true;
      },
      facets: (all) => ({ statuses: [...new Set(all.map(statusOf).filter(Boolean))].sort() }),
    });
  }
  @Patch('rounds/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async updateRound(@Param('id') id: string, @Body() body: unknown) {
    const roundId = requireEntityId(id);
    const parsed = updateRoundSchema.parse(body);
    const updated = await updateRound(this.rounds(), this.audit(), roundId, parsed);
    // Dates, enabled flag or order changed: statuses and the bracket follow on their own.
    if (updated) await this.refreshCompetition(await this.findEditionIdForRound(roundId));
    return updated;
  }
  @Delete('rounds/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async deleteRound(@Param('id') id: string) {
    const roundId = requireEntityId(id);
    const editionId = await this.findEditionIdForRound(roundId);
    const removed = await deleteRound(this.rounds(), this.audit(), roundId);
    await this.refreshCompetition(editionId);
    return removed;
  }

  @Post('brackets')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  createBracket(@Body() body: unknown) { return createBracket(this.brackets(), this.audit(), createBracketSchema.parse(body)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('brackets/:id')
  getBracket(@Param('id') id: string) { return getBracket(this.brackets(), requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('brackets/:id/nodes')
  listBracketNodes(@Param('id') id: string) { return this.brackets().listNodesByBracket(requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('brackets')
  listBrackets(@Query('divisionId') divisionId?: string) {
    const division = entityIdFromQuery(divisionId);
    if (division) return listBracketsByDivision(this.brackets(), division);
    throw new BadRequestException('divisionId is required');
  }
  @Patch('brackets/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  updateBracket(@Param('id') id: string, @Body() body: unknown) {
    return updateBracket(this.brackets(), this.audit(), requireEntityId(id), updateBracketSchema.parse(body));
  }
  @Delete('brackets/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  deleteBracket(@Param('id') id: string) { return deleteBracket(this.brackets(), this.audit(), requireEntityId(id)); }
  @Post('brackets/:bracketId/nodes')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  createNode(@Param('bracketId') bracketId: string, @Body() body: object) {
    return createBracketNode(this.brackets(), this.audit(), createBracketNodeSchema.parse({ ...body, bracket_id: bracketId }));
  }
  @Patch('bracket-nodes/:id')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  patchNode(@Param('id') id: string, @Body() body: unknown) {
    return patchBracketNode(this.brackets(), this.audit(), requireEntityId(id), patchBracketNodeSchema.parse(body));
  }
  @Post('bracket-nodes/:id/advance')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  advanceNode(@Param('id') id: string, @Body() body: unknown) {
    return advanceNodeWithResult(
      this.competition(), this.brackets(), this.audit(), requireEntityId(id), advanceBracketNodeSchema.parse(body).winner_team_id,
    );
  }
  @Post('bracket-nodes/:id/forfeit')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  forfeitNode(@Param('id') id: string, @Body() body: unknown) {
    return forfeitNodeWithResult(
      this.competition(), this.brackets(), this.audit(), requireEntityId(id), bracketNodeForfeitSchema.parse(body).side,
    );
  }
  /** Recovery: rebuild the automatic lobbies of one node after a mode change. */
  @Post('bracket-nodes/:id/ensure-lobbies')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  ensureNodeLobbies(@Param('id') id: string, @Body() body: unknown) {
    const parsed = ensureNodeLobbiesBodySchema.parse(body ?? {});
    return ensureBracketNodeLobbies(this.dbRead, this.dbWrite, this.audit(), requireEntityId(id), { mode: parsed.mode });
  }
  /** Async series: one shared draft per node, played in both lobbies (each with its own schedule). */
  @Get('bracket-nodes/:id/series-draft')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  getSeriesDraft(@Param('id') id: string) {
    return getSeriesDraft(this.brackets(), requireEntityId(id));
  }
  @Post('bracket-nodes/:id/series-draft/start')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async startSeriesDraft(@Param('id') id: string, @Body() body: unknown) {
    const parsed = startSeriesDraftSchema.parse(body ?? {});
    const locks = parsed.locks ?? await loadDraftLocks(this.dbRead, parsed.mappool_id);
    return startSeriesDraft(this.seriesDeps(), requireEntityId(id), { ...parsed, locks });
  }
  @Post('bracket-nodes/:id/series-draft/roll')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  rollSeriesDraft(@Param('id') id: string, @Body() body: unknown) {
    return rollSeriesDraft(this.seriesDeps(), requireEntityId(id), draftRollSchema.parse(body));
  }
  @Post('bracket-nodes/:id/series-draft/choice')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  chooseSeriesDraft(@Param('id') id: string, @Body() body: unknown) {
    return chooseSeriesDraft(this.seriesDeps(), requireEntityId(id), draftRollChoiceSchema.parse(body).choice);
  }
  @Post('bracket-nodes/:id/series-draft/protect')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  protectSeriesMap(@Param('id') id: string, @Body() body: unknown) {
    return this.seriesAction(id, 'protect', body);
  }
  @Post('bracket-nodes/:id/series-draft/ban')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  banSeriesMap(@Param('id') id: string, @Body() body: unknown) {
    return this.seriesAction(id, 'ban', body);
  }
  @Post('bracket-nodes/:id/series-draft/pick')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  pickSeriesMap(@Param('id') id: string, @Body() body: unknown) {
    return this.seriesAction(id, 'pick', body);
  }
  @Post('bracket-nodes/:id/series-draft/tiebreaker')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  setSeriesTiebreaker(@Param('id') id: string, @Body() body: unknown) {
    const parsed = seriesTiebreakerSchema.parse(body);
    return setSeriesTiebreaker(this.seriesDeps(), requireEntityId(id), requireEntityId(parsed.beatmap_id));
  }
  @Post('bracket-nodes/:id/series-draft/undo')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  undoSeriesDraft(@Param('id') id: string) {
    return undoSeriesDraft(this.seriesDeps(), requireEntityId(id));
  }
  /** Reads the scores of both lobbies and suggests the winner of each map. */
  @Post('bracket-nodes/:id/series-draft/import-scores')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  importSeriesScores(@Param('id') id: string) {
    return importSeriesScores({ ...this.seriesDeps(), competition: this.competition() }, requireEntityId(id));
  }
  @Post('bracket-nodes/:id/series-draft/confirm')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  confirmSeriesMap(@Param('id') id: string, @Body() body: unknown) {
    const parsed = confirmSeriesMapSchema.parse(body);
    return confirmSeriesMapWinner(this.seriesDeps(), requireEntityId(id), parsed);
  }
  @Post('bracket-nodes/:id/series-draft/finalize')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  finalizeSeries(@Param('id') id: string) {
    return finalizeSeries({ ...this.seriesDeps(), competition: this.competition() }, requireEntityId(id));
  }
  private seriesDeps() { return { brackets: this.brackets(), audit: this.audit() }; }
  private seriesAction(id: string, type: 'protect' | 'ban' | 'pick', body: unknown) {
    const parsed = draftMapActionSchema.parse(body);
    return applySeriesDraftAction(this.seriesDeps(), requireEntityId(id), {
      type, side: parsed.side, beatmap_id: requireEntityId(parsed.beatmap_id), slot: parsed.slot,
    });
  }
  /** Creates the rounds every division is missing (planner stages + bracket) and refreshes the brackets. */
  @Post('editions/:editionId/rounds/ensure')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async ensureRounds(@Param('editionId') editionId: string) {
    const resolved = requireEntityId(editionId);
    const result = await ensureEditionRounds(this.dbRead, this.dbWrite, this.audit(), resolved);
    await this.refreshCompetition(resolved);
    return result;
  }
  /** Idempotent refresh of round statuses and brackets; the worker also runs it for active editions. */
  @Post('editions/:editionId/sync')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async syncEdition(@Param('editionId') editionId: string) {
    await refreshEditionCompetition(this.dbRead, this.dbWrite, this.audit(), requireEntityId(editionId));
    return { ok: true };
  }
  @Post('editions/:editionId/bracket/generate')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  generateBracket(@Param('editionId') editionId: string, @Body() body: unknown) {
    const parsed = generateBracketBodySchema.parse(body ?? {});
    return generateEditionBracket(this.dbRead, this.dbWrite, this.audit(), requireEntityId(editionId), {
      roundId: parsed.round_id,
      mode: parsed.mode,
      force: parsed.force,
      createLobbies: parsed.create_lobbies,
      ...(parsed.division_id != null ? { divisionId: parsed.division_id, auto: true } : {}),
    });
  }

  @Post('lobbies')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  createLobby(@Body() body: unknown) { return createLobby(this.competition(), this.audit(), createLobbySchema.parse(body)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id')
  getLobby(@Param('id') id: string) { return getLobby(this.competition(), requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies')
  async listLobbies(@Query('editionId') editionId: string, @Query() query: Record<string, string>) {
    const id = requireEntityId(editionId);
    const all = (await listLobbies(this.competition(), id)) as Array<Record<string, unknown>>;
    const matchIds = (query.match_ids ?? query.matchIds ?? '').split(',').map((value) => value.trim()).filter(Boolean);
    const rows = matchIds.length
      ? lobbiesOfMatches(all, (await listMatches(this.competition(), id)) as Array<Record<string, unknown>>, matchIds)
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
  updateLobby(@Param('id') id: string, @Body() body: unknown) {
    return updateLobby(this.competition(), this.audit(), requireEntityId(id), updateLobbySchema.parse(body));
  }
  @Delete('lobbies/:id')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  deleteLobby(@Param('id') id: string) { return deleteLobby(this.competition(), this.audit(), requireEntityId(id)); }
  @Post('lobbies/:id/schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  scheduleLobby(@Param('id') id: string, @Body() body: unknown) {
    return scheduleLobby(this.competition(), this.audit(), requireEntityId(id), scheduleLobbySchema.parse(body));
  }
  @Post('lobbies/:id/close')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  closeLobby(@Param('id') id: string, @Query('advance') advance?: string) {
    if (advance === '1' || advance === 'true') {
      return closeLobbyAndAdvance(this.competition(), this.brackets(), this.audit(), requireEntityId(id));
    }
    return closeLobby(this.competition(), this.audit(), requireEntityId(id));
  }
  @Post('lobbies/:id/lock-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  lockScores(@Param('id') id: string) { return lockLobbyScores(this.competition(), this.audit(), requireEntityId(id)); }
  @Post('lobbies/:id/unlock-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  unlockScores(@Param('id') id: string) { return unlockLobbyScores(this.competition(), this.audit(), requireEntityId(id)); }
  @Post('lobbies/:id/roles/:role')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  assignRole(@Param('id') id: string, @Param('role') role: string, @Body() body: unknown) {
    const parsedRole = lobbyRoleSchema.parse(role);
    return assignLobbyRole(
      this.competition(), this.audit(), requireEntityId(id), parsedRole,
      assignLobbyRoleSchema.parse(body).user_id,
    );
  }
  @Post('lobbies/:id/roles/:role/join')
  @RequireStaffCapability('lobbyRole')
  joinRole(@Param('id') id: string, @Param('role') role: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return joinLobbyStaff(
      this.competition(), this.audit(), requireEntityId(id), lobbyRoleSchema.parse(role),
      actingUserId(request, assignLobbyRoleSchema.parse(body).user_id),
    );
  }
  @Post('lobbies/:id/roles/:role/leave')
  @RequireStaffCapability('lobbyRole')
  leaveRole(@Param('id') id: string, @Param('role') role: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return leaveLobbyStaff(
      this.competition(), this.audit(), requireEntityId(id), lobbyRoleSchema.parse(role),
      actingUserId(request, assignLobbyRoleSchema.parse(body).user_id),
    );
  }
  @Delete('lobbies/:id/roles/:role')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  clearRole(@Param('id') id: string, @Param('role') role: string) {
    return clearLobbyRole(this.competition(), this.audit(), requireEntityId(id), lobbyRoleSchema.parse(role));
  }
  @Delete('lobbies/:id/roles')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  clearRoles(@Param('id') id: string) { return clearLobbyRoles(this.competition(), this.audit(), requireEntityId(id)); }
  @Post('lobbies/:id/forfeit')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  forfeit(@Param('id') id: string, @Body() body: unknown) {
    return forfeitLobby(
      this.competition(), this.audit(), requireEntityId(id), lobbyForfeitSchema.parse(body), undefined, this.brackets(),
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id/standings')
  async standings(@Param('id') id: string) {
    const lobby = await getLobby(this.competition(), requireEntityId(id));
    if (!lobby) throw new NotFoundException('Lobby not found');
    return getLobbyStandings(lobby);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id/autoref')
  async autoref(@Param('id') id: string) {
    const lobby = await getLobby(this.competition(), requireEntityId(id));
    if (!lobby) throw new NotFoundException('Lobby not found');
    const match = await getMatchByLobby(this.competition(), requireEntityId(id));
    return getLobbyAutorefSnapshot(lobby, match);
  }

  @Patch('lobbies/:id/autoref')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async patchAutoref(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const input = lobbyAutorefereeSchema.parse(body);
    const result = await setLobbyAutorefereeEnabled(
      this.competition(),
      this.audit(),
      lobbyId,
      input.enabled,
    );
    let bancho: { dispatched: boolean; workerId?: string; stopped?: boolean } | undefined;
    const accountKey = Number.isFinite(result.edition_id) && result.edition_id > 0
      ? `edition:${result.edition_id}`
      : banchoEnv.BANCHO_ACCOUNT_ID;
    if (!input.enabled) {
      try {
        await setLobbyDraftMode(this.competition(), this.audit(), lobbyId, 'manual');
      } catch (error) {
        competitionLog.warn('lobby.autoref.draft_mode_failed', {
          lobbyId,
          error: String(error),
        });
      }
      try {
        const { workerId } = await enqueueToLiveReferee(banchoQueues.get, banchoAffinity, lobbyId, {
          type: 'stop_auto_ref',
          accountKey,
          payload: {},
        });
        bancho = { dispatched: false, workerId: workerId ?? undefined, stopped: true };
      } catch (error) {
        competitionLog.warn('lobby.autoref.stop_enqueue_failed', {
          lobbyId,
          error: String(error),
        });
      }
    } else if (input.start !== false) {
      try {
        const routed = await enqueueToLobbyOwner(
          banchoQueues.get,
          banchoAffinity,
          {
            lobbyId,
            accountId: accountKey,
            maxConcurrent: await banchoLimitForEdition(this.billing, this.dbRead, Number(result.edition_id)),
            command: {
              type: 'start_auto_ref',
              accountKey,
              payload: {},
            },
          },
        );
        bancho = { dispatched: routed.dispatched, workerId: routed.workerId ?? undefined };
      } catch (error) {
        competitionLog.warn('lobby.autoref.start_enqueue_failed', {
          lobbyId,
          error: String(error),
        });
        if (error instanceof Error && error.message === 'bancho_capacity_exceeded') {
          await setLobbyAutorefereeEnabled(this.competition(), this.audit(), lobbyId, false);
          throw banchoCapacityExceeded(await banchoLimitForEdition(this.billing, this.dbRead, Number(result.edition_id)));
        }
        // Flag is persisted; staff can retry via referee dispatch.
      }
    }
    const lobby = await getLobby(this.competition(), lobbyId);
    const match = await getMatchByLobby(this.competition(), lobbyId);
    return {
      ...getLobbyAutorefSnapshot(lobby ?? {}, match),
      enabled: result.enabled,
      ...(bancho ? { bancho } : {}),
    };
  }

  /** Closes (or reopens) a qualifier round: seeds are final with the teams that played. */
  @Post('rounds/:id/finalize-qualifier')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async finalizeQualifier(@Param('id') id: string, @Body() body: unknown) {
    const { closed } = finalizeQualifierRoundSchema.parse(body ?? {});
    const roundId = requireEntityId(id);
    const { edition_id } = await finalizeQualifierRound(this.dbRead, this.dbWrite, this.audit(), roundId, { closed });
    await this.refreshCompetition(edition_id);
    return getRound(this.rounds(), roundId);
  }

  /** Tables of a group stage round, its draw and who would qualify right now. */
  @Get('rounds/:id/groups')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  groupStage(@Param('id') id: string) {
    return getGroupStage(this.dbRead, requireEntityId(id));
  }

  /** Draws the groups again or saves the ones staff made by hand. */
  @Post('rounds/:id/groups/draw')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async drawGroupStage(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const roundId = requireEntityId(id);
    await setGroupDraw(this.dbWrite, this.audit(), roundId, groupDrawSchema.parse(body ?? {}), request.userId);
    // Read back from the primary: a replica may not have the groups yet.
    return getGroupStage(this.dbWrite, roundId);
  }

  /** Closes (or reopens) the group stage: the qualified teams seed the bracket. */
  @Post('rounds/:id/groups/finalize')
  @RequireStaffCapability(StaffCapability.ModifyBracketNodes)
  async finalizeGroups(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const roundId = requireEntityId(id);
    const { edition_id } = await finalizeGroupStage(
      this.dbWrite, this.audit(), roundId, finalizeGroupStageSchema.parse(body ?? {}), request.userId,
    );
    await this.refreshCompetition(edition_id);
    return getGroupStage(this.dbWrite, roundId);
  }

  @Post('lobbies/:id/referee_dispatch')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  async refereeDispatch(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const action = (body && typeof body === 'object' && 'action' in body
      ? (body as { action: Record<string, unknown> }).action
      : body) as Record<string, unknown>;
    if (!action || typeof action !== 'object' || !('type' in action)) {
      throw new BadRequestException('referee_dispatch requires action with type');
    }
    try {
      const { workerId } = await enqueueRefereeDispatch(banchoQueues.get, banchoAffinity, lobbyId, action);
      return { ok: true, queued: workerId != null };
    } catch (error) {
      competitionLog.warn('referee_dispatch.enqueue_failed', {
        lobbyId,
        actionType: typeof action.type === 'string' ? action.type : undefined,
        error: String(error),
      });
      throw new ServiceUnavailableException({
        message: 'Failed to enqueue referee_dispatch',
        error: 'REFEREE_DISPATCH_UNAVAILABLE',
        detail: String(error),
      });
    }
  }

  @Post('lobbies/:id/match')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  ensureMatch(@Param('id') id: string, @Body() body: unknown) {
    return ensureMatch(this.competition(), this.audit(), requireEntityId(id), ensureMatchSchema.parse(body));
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id/match')
  matchByLobby(@Param('id') id: string) { return getMatchByLobby(this.competition(), requireEntityId(id)); }
  @Post(['lobbies/:id/import-osu-scores', 'lobbies/:id/import-scores'])
  @RequireStaffCapability(StaffCapability.ModifyScores)
  importScores(@Param('id') id: string, @Body() body: unknown) {
    const parsed = importScoresRequestSchema.parse(body);
    const hasGames = Boolean(parsed.match && parsed.games);
    const hasEvents = Boolean(parsed.match && parsed.events);
    const matchIdOnly = Boolean(
      (parsed.osuMatchId || parsed.osu_match_id) && !parsed.payload && !hasGames && !hasEvents,
    );
    const input = hasGames
      ? { match: parsed.match, games: parsed.games }
      : hasEvents
        ? { match: parsed.match, events: parsed.events }
        : {
          ...parsed,
          // link-only when explicitly requested, or match-id-only without a configured fetcher.
          linkOnly: parsed.linkOnly ?? (matchIdOnly && !osuMatchFetcher),
        };
    return importOsuScores(this.competition(), this.audit(), requireEntityId(id), input, undefined, osuMatchFetcher);
  }
  @Post('lobbies/:id/teams')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  addLobbyTeam(@Param('id') id: string, @Body() body: unknown) {
    const { team_id } = lobbyTeamMutationSchema.parse(body);
    return addLobbyTeamUseCase(
      this.competition(),
      this.audit(),
      requireEntityId(id),
      requireEntityId(team_id),
    );
  }
  @Delete('lobbies/:id/teams/:teamId')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  removeLobbyTeam(@Param('id') id: string, @Param('teamId') teamId: string) {
    return removeLobbyTeamUseCase(
      this.competition(),
      this.audit(),
      requireEntityId(id),
      requireEntityId(teamId),
    );
  }
  @Post('lobbies/:id/bancho-invite')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  banchoInvite(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const { player_id } = banchoInviteSchema.parse(body);
    return assertBanchoInvite(
      this.competition(), this.screening(), this.audit(), lobbyId, requireEntityId(player_id), undefined,
      createQueuedBanchoInvitePort(banchoIrcQueue, lobbyId),
    );
  }
  @Post('lobbies/:id/bancho-addref')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  banchoAddref(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const input = banchoAddrefSchema.parse(body);
    const osuId = input.osu_id != null ? requireEntityId(input.osu_id) : undefined;
    return assertBanchoAddref(
      this.competition(), this.audit(), lobbyId, { osu_id: osuId, username: input.username }, undefined,
      (externalId) => enqueueBanchoAddref(banchoIrcQueue, lobbyId, {
        externalId,
        osuId: input.osu_id,
        username: input.username,
      }),
    );
  }
  @Post('lobbies/:id/bancho-failover')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  banchoFailover(@Param('id') id: string, @Body() body: unknown) {
    const input = banchoFailoverSchema.parse(body ?? {});
    return assertBanchoFailover(
      this.competition(),
      this.audit(),
      requireEntityId(id),
      { worker_id: input.worker_id != null ? requireEntityId(input.worker_id) : undefined },
      undefined,
      async (lobbyId) => reclaimLobbyToDispatch(banchoAffinity, banchoDispatchQueue, lobbyId, 'manual'),
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id/draft')
  getDraft(@Param('id') id: string) {
    return getLobbyDraft(this.competition(), requireEntityId(id));
  }
  @Post('lobbies/:id/draft/start')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async startDraft(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const input = startDraftSchema.parse(body ?? {});
    let allowAuto = false;
    let ircLimit = banchoEnv.BANCHO_MAX_CONCURRENT_LOBBIES;
    let accountKey: string | undefined;
    if (input.mode === 'auto') {
      const lobby = await this.competition().getLobby(lobbyId);
      const editionId = Number((lobby as Record<string, unknown> | undefined)?.edition_id);
      if (Number.isFinite(editionId) && editionId > 0) {
        accountKey = `edition:${editionId}`;
        ircLimit = await banchoLimitForEdition(this.billing, this.dbRead, editionId);
      }
      allowAuto = true;
    }
    const started = await startLobbyDraft(this.competition(), this.audit(), lobbyId, {
      mode: input.mode,
      mappool_id: input.mappool_id,
      rules: input.rules,
      locks: await loadDraftLocks(this.dbRead, input.mappool_id),
      allowAuto,
    });
    if (input.mode === 'auto') {
      try {
        const routed = await enqueueToLobbyOwner(
          banchoQueues.get,
          banchoAffinity,
          {
            lobbyId,
            accountId: accountKey ?? banchoEnv.BANCHO_ACCOUNT_ID,
            maxConcurrent: ircLimit,
            command: {
              type: 'start_auto_ref',
              accountKey,
              payload: {
                mappool_id: input.mappool_id,
                rules: input.rules ?? {},
              },
            },
          },
        );
        return { ...started, bancho: { dispatched: routed.dispatched, workerId: routed.workerId } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'bancho_capacity_exceeded') {
          throw banchoCapacityExceeded(ircLimit);
        }
        throw error;
      }
    }
    return started;
  }
  @Post('lobbies/:id/draft/roll')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftRoll(@Param('id') id: string, @Body() body: unknown) {
    return rollLobbyDraft(this.competition(), this.audit(), requireEntityId(id), draftRollSchema.parse(body));
  }
  @Post('lobbies/:id/draft/choice')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftChoice(@Param('id') id: string, @Body() body: unknown) {
    return chooseLobbyDraft(this.competition(), this.audit(), requireEntityId(id), draftRollChoiceSchema.parse(body).choice);
  }
  @Post('lobbies/:id/draft/protect')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftProtect(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const parsed = draftMapActionSchema.parse(body);
    const beatmapId = requireEntityId(parsed.beatmap_id);
    const result = await draftLobbyAction(this.competition(), this.audit(), lobbyId, {
      type: 'protect', side: parsed.side, beatmap_id: beatmapId, slot: parsed.slot,
    });
    await dispatchToAutorefereeIfAuto(this.competition(), lobbyId, {
      type: 'draft.protect',
      slot: parsed.slot ?? parsed.beatmap_id,
      side: parsed.side,
    });
    return result;
  }
  @Post('lobbies/:id/draft/ban')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftBan(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const parsed = draftMapActionSchema.parse(body);
    const beatmapId = requireEntityId(parsed.beatmap_id);
    const result = await draftLobbyAction(this.competition(), this.audit(), lobbyId, {
      type: 'ban', side: parsed.side, beatmap_id: beatmapId, slot: parsed.slot,
    });
    await dispatchToAutorefereeIfAuto(this.competition(), lobbyId, {
      type: 'draft.ban',
      slot: parsed.slot ?? parsed.beatmap_id,
      side: parsed.side,
    });
    return result;
  }
  @Post('lobbies/:id/draft/pick')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftPick(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const parsed = draftMapActionSchema.parse(body);
    const beatmapId = requireEntityId(parsed.beatmap_id);
    const result = await draftLobbyAction(this.competition(), this.audit(), lobbyId, {
      type: 'pick', side: parsed.side, beatmap_id: beatmapId, slot: parsed.slot,
    });
    await dispatchToAutorefereeIfAuto(this.competition(), lobbyId, {
      type: 'draft.pick',
      slot: parsed.slot ?? parsed.beatmap_id,
      side: parsed.side,
    });
    return result;
  }
  @Post('lobbies/:id/draft/play')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftPlay(@Param('id') id: string, @Body() body: unknown) {
    return draftPlayResult(
      this.competition(), this.audit(), requireEntityId(id), draftPlaySchema.parse(body).winner,
    );
  }
  @Post('lobbies/:id/draft/undo')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftUndo(@Param('id') id: string) {
    const lobbyId = requireEntityId(id);
    const result = await undoLobbyDraft(this.competition(), this.audit(), lobbyId);
    await dispatchToAutorefereeIfAuto(this.competition(), lobbyId, { type: 'draft.undo' });
    return result;
  }
  @Post('lobbies/:id/draft/skip')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftSkip(@Param('id') id: string) {
    const lobbyId = requireEntityId(id);
    return skipLobbyDraftStep(this.competition(), this.audit(), lobbyId);
  }
  @Patch('lobbies/:id/draft/score')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  async draftScore(@Param('id') id: string, @Body() body: unknown) {
    return patchLobbyDraftScore(this.competition(), this.audit(), requireEntityId(id), draftScoreSchema.parse(body));
  }
  @Patch('lobbies/:id/draft/sides')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftSides(@Param('id') id: string, @Body() body: unknown) {
    return patchLobbyDraftSides(
      this.competition(), this.audit(), requireEntityId(id), draftSidesSchema.parse(body),
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches')
  async listMatches(@Query('editionId') editionId: string, @Query() query: Record<string, string>) {
    const id = requireEntityId(editionId);
    const all = (await listMatches(this.competition(), id)) as Array<Record<string, unknown>>;
    const rows = query.staff
      ? matchesStaffedBy(all, (await listLobbies(this.competition(), id)) as Array<Record<string, unknown>>, query.staff)
      : all;
    const teams = query.page ? await this.roster.listTeamsByEdition(id) : [];
    const teamName = new Map(teams.map((team) => [String(team.id), String(team.name ?? '')]));
    const enriched: Array<Record<string, unknown>> = rows.map((row) => ({
      ...row,
      home_team_name: teamName.get(String(row.home_team_id ?? row.homeTeamId ?? '')) ?? null,
      away_team_name: teamName.get(String(row.away_team_id ?? row.awayTeamId ?? '')) ?? null,
    }));
    return respondList(enriched, query, {
      keys: ['name', 'status', 'home_team_name', 'away_team_name'],
      filter: (row, record) => {
        if (record.division === '__none__' && (row.division_id ?? row.divisionId) != null) return false;
        if (record.division && record.division !== '__none__' && String(row.division_id ?? row.divisionId ?? '') !== record.division) return false;
        if (record.round && String(row.round_id ?? row.roundId ?? '') !== record.round) return false;
        if (record.status && String(row.status ?? '') !== record.status) return false;
        if (record.excludeRounds) {
          const excluded = new Set(record.excludeRounds.split(',').filter(Boolean));
          if (excluded.has(String(row.round_id ?? row.roundId ?? ''))) return false;
        }
        return true;
      },
      facets: (all) => ({
        statuses: [...new Set(all.map((row) => String(row.status ?? '')).filter(Boolean))].sort(),
      }),
    });
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id')
  getMatch(@Param('id') id: string) { return getMatch(this.competition(), requireEntityId(id)); }
  @Patch('matches/:id')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  updateMatch(@Param('id') id: string, @Body() body: unknown) {
    return updateMatch(this.competition(), this.audit(), requireEntityId(id), updateMatchSchema.parse(body));
  }
  @Patch('matches/:id/meta')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  patchMatchMeta(@Param('id') id: string, @Body() body: unknown) {
    return patchMatchMeta(this.competition(), this.audit(), requireEntityId(id), patchMatchMetaSchema.parse(body));
  }
  @Post('matches/:id/schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  scheduleMatch(@Param('id') id: string, @Body() body: unknown) {
    return scheduleMatch(this.competition(), this.audit(), requireEntityId(id), scheduleLobbySchema.parse(body).scheduledAt);
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id/team-scores')
  teamScores(@Param('id') id: string) { return listTeamScores(this.competition(), requireEntityId(id)); }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id/match-scores')
  matchScores(@Param('id') id: string) { return listMatchScores(this.competition(), requireEntityId(id)); }

  @Post('team-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  teamScore(@Body() body: unknown) {
    return upsertTeamScore(this.competition(), this.audit(), upsertTeamScoreSchema.parse(body));
  }
  @Post('match-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  matchScore(@Body() body: unknown) {
    return upsertMatchScore(this.competition(), this.audit(), upsertMatchScoreSchema.parse(body));
  }
  @Post('player-scores')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  playerScore(@Body() body: unknown) {
    return upsertPlayerScore(this.competition(), this.audit(), upsertPlayerScoreSchema.parse(body));
  }
  /**
   * Staff override — sets `statistics.staffOverride: true`; never re-multiplied on import.
   * Body: `{ score, accuracy?, combo?, statistics? }` keyed by match_score_id + player_id.
   */
  @Patch('player-scores/:matchScoreId/:playerId')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  patchPlayerScore(
    @Param('matchScoreId') matchScoreId: string,
    @Param('playerId') playerId: string,
    @Body() body: unknown,
  ) {
    const input = patchPlayerScoreOverrideSchema.parse(body);
    return patchPlayerScoreOverride(
      this.competition(),
      this.audit(),
      requireEntityId(matchScoreId),
      requireEntityId(playerId),
      input,
    );
  }
  @Post('referee-releases')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  createRelease(@Body() body: unknown) {
    return createRefereeRelease(this.competition(), this.audit(), createRefereeReleaseSchema.parse(body));
  }
  @Patch('referee-releases/:id')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  updateRelease(@Param('id') id: string, @Body() body: unknown) {
    return updateRefereeRelease(this.competition(), this.audit(), requireEntityId(id), updateRefereeReleaseSchema.parse(body));
  }
  @Post('referee-releases/:id/publish')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  publishRelease(@Param('id') id: string) {
    return publishRefereeRelease(this.competition(), this.audit(), requireEntityId(id));
  }
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('referee-releases')
  releases(@Query('matchId') matchId: string) { return listRefereeReleases(this.competition(), requireEntityId(matchId)); }
}

@Controller('site/competition')
class CompetitionSiteController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly roster: RosterService,
  ) {}
  private rounds() { return new DrizzleRoundRepository(this.dbRead, this.dbWrite); }
  private brackets() { return new DrizzleBracketRepository(this.dbRead, this.dbWrite); }
  private competition() { return new DrizzleCompetitionRepository(this.dbRead, this.dbWrite); }

  /** The rounds of some rows, to know which of them are turned off. */
  private async roundsOf(rows: readonly object[]) {
    const ids = [...new Set(rows.flatMap((row) => {
      const { round_id } = row as { round_id?: unknown };
      return round_id == null ? [] : [Number(round_id)];
    }))];
    if (!ids.length) return [];
    return this.dbRead.select({ id: rounds.id, settings: rounds.settings })
      .from(rounds).where(inArray(rounds.id, ids));
  }
  private async publicMatch(id: number) {
    const row = await getMatch(this.competition(), id);
    if (!row || !publicMatches([row], await this.roundsOf([row])).length) {
      throw new NotFoundException('Match not found');
    }
    return row;
  }

  @Get('editions/:editionId/brackets-bundle')
  bracketsBundle(@Param('editionId') id: string) {
    return buildSiteBracketsBundle(
      { dbRead: this.dbRead, dbWrite: this.dbWrite, roster: this.roster },
      requireEntityId(id),
    );
  }

  @Get('editions/:editionId/rounds')
  async roundsByEdition(@Param('editionId') id: string, @Query() query: Record<string, string>) {
    const rows = publicRounds(await listRoundsByEdition(this.rounds(), requireEntityId(id)));
    return respondList(rows as Array<Record<string, unknown>>, query, { keys: ['name', 'status'] });
  }
  @Get('divisions/:divisionId/brackets')
  bracketsByDivision(@Param('divisionId') id: string) {
    return listBracketsByDivision(this.brackets(), requireEntityId(id));
  }
  @Get('brackets/:id')
  bracket(@Param('id') id: string) { return getBracket(this.brackets(), requireEntityId(id)); }
  @Get('brackets/:id/nodes')
  async bracketNodes(@Param('id') id: string) {
    const nodes = await this.brackets().listNodesByBracket(requireEntityId(id));
    return inActiveRounds(nodes, await this.roundsOf(nodes));
  }
  @Get('editions/:editionId/lobbies')
  async lobbies(@Param('editionId') id: string, @Query() query: Record<string, string>) {
    const editionId = requireEntityId(id);
    const [lobbies, rounds] = await Promise.all([
      listLobbies(this.competition(), editionId), listRoundsByEdition(this.rounds(), editionId),
    ]);
    const rows = inActiveRounds(lobbies, rounds);
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'status'],
      filter: (row, record) => {
        if (record.round && String(row.round_id ?? row.roundId ?? '') !== record.round) return false;
        if (record.status && String(row.status ?? '') !== record.status) return false;
        return true;
      },
    });
  }
  @Get('editions/:editionId/matches')
  async matches(@Param('editionId') id: string, @Query() query: Record<string, string>) {
    const editionId = requireEntityId(id);
    const [rows, rounds] = await Promise.all([
      listMatches(this.competition(), editionId), listRoundsByEdition(this.rounds(), editionId),
    ]);
    const visible = publicMatches(rows, rounds);
    const teams = query.page ? await this.roster.listTeamsByEdition(editionId) : [];
    const teamName = new Map(teams.map((team) => [String(team.id), String(team.name ?? '')]));
    const enriched: Array<Record<string, unknown>> = (visible as Array<Record<string, unknown>>).map((row) => ({
      ...row,
      home_team_name: teamName.get(String(row.home_team_id ?? row.homeTeamId ?? '')) ?? null,
      away_team_name: teamName.get(String(row.away_team_id ?? row.awayTeamId ?? '')) ?? null,
    }));
    return respondList(enriched, query, {
      keys: ['name', 'status', 'home_team_name', 'away_team_name'],
      filter: (row, record) => {
        if (!record.team) return true;
        const home = String(row.home_team_id ?? row.homeTeamId ?? '');
        const away = String(row.away_team_id ?? row.awayTeamId ?? '');
        return home === record.team || away === record.team;
      },
    });
  }
  @Get('lobbies/:id')
  async lobby(@Param('id') id: string) {
    const row = await getLobby(this.competition(), requireEntityId(id));
    if (row && !inActiveRounds([row], await this.roundsOf([row])).length) throw new NotFoundException('Lobby not found');
    return row;
  }
  @Get('matches/:id')
  match(@Param('id') id: string) { return this.publicMatch(requireEntityId(id)); }
  @Get('matches/:id/team-scores')
  async matchTeamScores(@Param('id') id: string) {
    await this.publicMatch(requireEntityId(id));
    return listTeamScores(this.competition(), requireEntityId(id));
  }
  @Get('matches/:id/match-scores')
  async matchScores(@Param('id') id: string) {
    await this.publicMatch(requireEntityId(id));
    return listMatchScores(this.competition(), requireEntityId(id));
  }
}

@Controller('dashboard')
class CompetitionGapController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly billing: BillingService,
  ) {}

  @Post('editions/:editionId/auto-schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async autoScheduleEdition(@Param('editionId') editionId: string, @Body() body: unknown) {
    const resolved = requireEntityId(editionId);
    await assertEditionDonorAccess(this.billing, this.dbRead, resolved);
    return runAutoSchedule(this.dbWrite, resolved, autoScheduleBodySchema.parse(body ?? {}));
  }

  @Post('rounds/:roundId/auto-schedule')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async autoScheduleRound(@Param('roundId') roundId: string, @Body() body: unknown) {
    const resolvedRoundId = requireEntityId(roundId);
    const [row] = await this.dbRead.select({ edition_id: divisions.edition_id })
      .from(rounds)
      .innerJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(eq(rounds.id, resolvedRoundId))
      .limit(1);
    if (!row?.edition_id) throw new NotFoundException('Round not found');
    await assertEditionDonorAccess(this.billing, this.dbRead, row.edition_id);
    return runAutoSchedule(
      this.dbWrite,
      row.edition_id,
      autoScheduleBodySchema.parse(body ?? {}),
      { roundId: resolvedRoundId },
    );
  }

  @Post('rounds/:roundId/generate-qualifier-lobbies')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async generateQualifierLobbies(@Param('roundId') roundId: string, @Body() body: unknown) {
    const resolvedRoundId = requireEntityId(roundId);
    const [row] = await this.dbRead.select({ edition_id: divisions.edition_id })
      .from(rounds)
      .innerJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(eq(rounds.id, resolvedRoundId))
      .limit(1);
    if (!row?.edition_id) throw new NotFoundException('Round not found');
    // Free core path: qualifier grid is not donation-gated (unlike full auto-schedule).
    return runAutoSchedule(
      this.dbWrite,
      row.edition_id,
      generateQualifierLobbiesBodySchema.parse(body ?? {}),
      { freeQualifier: true, roundId: resolvedRoundId },
    );
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('matches/:id/corrections')
  corrections(@Param('id') id: string) {
    return getMatchCorrections(this.dbRead, requireEntityId(id));
  }

  @Get('referee/releases')
  refereeClientReleases() {
    return getRefereeClientReleasesCatalog();
  }

  @Get('referee/desktop-policy')
  refereeDesktopPolicy() {
    return getRefereeDesktopPolicy();
  }
}

/** Public alias matching Go `GET /referee/releases`. */
@Controller('referee')
class RefereeClientReleasesController {
  @Get('releases')
  releases() {
    return getRefereeClientReleasesCatalog();
  }

  @Get('desktop-policy')
  desktopPolicy() {
    return getRefereeDesktopPolicy();
  }
}

@Module({
  imports: [IdentityModule, RosterModule, PlatformModule],
  controllers: [
    CompetitionDashboardController,
    CompetitionSiteController,
    CompetitionGapController,
    RefereeClientReleasesController,
  ],
})
export class CompetitionModule {}
