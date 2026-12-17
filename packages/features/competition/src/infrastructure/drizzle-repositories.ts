import { and, asc, eq, or, sql } from 'drizzle-orm';
import { emitDomainEvent } from '@osutourney/audit';
import type {
  CreateBracketDto, CreateBracketNodeDto, CreateLobbyDto, CreateRefereeReleaseDto, CreateRoundDto,
  EnsureMatchDto, UpdateBracketDto, UpdateLobbyDto, UpdateMatchDto, UpdateRefereeReleaseDto,
  UpdateRoundDto, UpsertMatchScoreDto, UpsertPlayerScoreDto, UpsertTeamScoreDto,
} from '@osutourney/contracts';
import {
  bracketNodes, brackets, divisions, lobbies, matches, matchScores, phases, players, playerScores,
  refereeReleases, rounds, teamScores, users, type Database,
} from '@osutourney/database';
import type {
  BracketNode, BracketRepository, CompetitionRepository, Entity, RoundRepository,
} from '../domain/index.js';

async function one<T>(query: Promise<T[]>): Promise<T | undefined> {
  return (await query)[0];
}

export class DrizzleRoundRepository implements RoundRepository {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}
  create(input: CreateRoundDto) { return one(this.dbWrite.insert(rounds).values(input).returning()); }
  get(id: number) { return one(this.dbRead.select().from(rounds).where(eq(rounds.id, id)).limit(1)); }
  listByPhase(phaseId: number) {
    return this.dbRead.select().from(rounds).where(eq(rounds.phase_id, phaseId)).orderBy(asc(rounds.index));
  }
  listByDivision(divisionId: number) {
    return this.dbRead.select().from(rounds).where(eq(rounds.division_id, divisionId)).orderBy(asc(rounds.index));
  }
  listByEdition(editionId: number) {
    return this.dbRead.select({
      id: rounds.id,
      phase_id: rounds.phase_id,
      division_id: rounds.division_id,
      index: rounds.index,
      name: rounds.name,
      startsAt: rounds.startsAt,
      endsAt: rounds.endsAt,
      settings: rounds.settings,
      createdAt: rounds.createdAt,
      updatedAt: rounds.updatedAt,
    }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(or(eq(divisions.edition_id, editionId), eq(phases.edition_id, editionId)))
      .orderBy(asc(phases.index), asc(rounds.index));
  }
  update(id: number, input: UpdateRoundDto) {
    return one(this.dbWrite.update(rounds).set(input).where(eq(rounds.id, id)).returning());
  }
  delete(id: number) { return one(this.dbWrite.delete(rounds).where(eq(rounds.id, id)).returning()); }
}

export class DrizzleBracketRepository implements BracketRepository {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}
  create(input: CreateBracketDto) { return one(this.dbWrite.insert(brackets).values(input).returning()); }
  get(id: number) { return one(this.dbRead.select().from(brackets).where(eq(brackets.id, id)).limit(1)); }
  listByPhase(phaseId: number) {
    return this.dbRead.select().from(brackets).where(eq(brackets.phase_id, phaseId)).orderBy(asc(brackets.createdAt));
  }
  listByDivision(divisionId: number) {
    return this.dbRead.select().from(brackets).where(eq(brackets.division_id, divisionId)).orderBy(asc(brackets.createdAt));
  }
  update(id: number, input: UpdateBracketDto) {
    return one(this.dbWrite.update(brackets).set(input).where(eq(brackets.id, id)).returning());
  }
  delete(id: number) { return one(this.dbWrite.delete(brackets).where(eq(brackets.id, id)).returning()); }
  createNode(input: CreateBracketNodeDto) {
    return one(this.dbWrite.insert(bracketNodes).values(input).returning()) as Promise<BracketNode | undefined>;
  }
  getNode(id: number) {
    return one(this.dbRead.select().from(bracketNodes).where(eq(bracketNodes.id, id)).limit(1)) as Promise<BracketNode | undefined>;
  }
  listNodesByBracket(bracketId: number) {
    return this.dbRead.select().from(bracketNodes)
      .where(eq(bracketNodes.bracket_id, bracketId))
      .orderBy(asc(bracketNodes.index)) as Promise<BracketNode[]>;
  }
  updateNodeState(id: number, state: Record<string, unknown>) {
    return one(this.dbWrite.update(bracketNodes).set({ state }).where(eq(bracketNodes.id, id)).returning()) as Promise<BracketNode | undefined>;
  }
}

export class DrizzleCompetitionRepository implements CompetitionRepository {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}

  createLobby(input: CreateLobbyDto) { return one(this.dbWrite.insert(lobbies).values(input).returning()); }
  getLobby(id: number) { return one(this.dbRead.select().from(lobbies).where(eq(lobbies.id, id)).limit(1)); }
  listLobbies(editionId: number) {
    return this.dbRead.select().from(lobbies).where(eq(lobbies.edition_id, editionId)).orderBy(asc(lobbies.scheduledAt));
  }
  listLobbiesByBracketNode(nodeId: number) {
    return this.dbRead.select().from(lobbies).where(
      sql`coalesce(${lobbies.settings}->>'bracket_node_id', '') = ${nodeId}`,
    ).orderBy(asc(lobbies.scheduledAt));
  }
  listLobbiesPendingAdvancement() {
    return this.dbRead.select().from(lobbies).where(sql`
      ${lobbies.status} in ('finished', 'closed')
      and coalesce(${lobbies.settings}->>'advancement_applied_at', '') = ''
      and jsonb_typeof(${lobbies.settings}->'advanced_team_ids') = 'array'
      and jsonb_array_length(${lobbies.settings}->'advanced_team_ids') > 0
    `).orderBy(asc(lobbies.endedAt));
  }
  updateLobby(id: number, input: UpdateLobbyDto) {
    return one(this.dbWrite.update(lobbies).set(input).where(eq(lobbies.id, id)).returning());
  }
  deleteLobby(id: number) { return one(this.dbWrite.delete(lobbies).where(eq(lobbies.id, id)).returning()); }
  patchLobby(id: number, values: Record<string, unknown>) {
    return one(this.dbWrite.update(lobbies).set(values).where(eq(lobbies.id, id)).returning());
  }
  patchLobbySettings(id: number, values: Record<string, unknown>) {
    return one(this.dbWrite.update(lobbies).set({
      settings: sql`coalesce(${lobbies.settings}, '{}'::jsonb) || ${JSON.stringify(values)}::jsonb`,
    }).where(eq(lobbies.id, id)).returning());
  }

  async ensureMatch(lobbyId: number, input: EnsureMatchDto = {}) {
    const existing = await this.getMatchByLobby(lobbyId);
    if (existing) return existing;
    const lobby = await this.getLobby(lobbyId);
    if (!lobby || typeof lobby.edition_id !== 'number') throw new Error('Lobby not found');
    const created = await one(this.dbWrite.insert(matches).values({
      edition_id: lobby.edition_id,
      round_id: typeof lobby.round_id === 'number' ? lobby.round_id : null,
      lobby_id: lobbyId,
      ...input,
    }).returning());
    if (!created) throw new Error('Unable to create match');
    return created;
  }
  getMatch(id: number) {
    return one(this.dbRead.select().from(matches).where(eq(matches.id, id)).limit(1));
  }
  getMatchByLobby(lobbyId: number) {
    return one(this.dbRead.select().from(matches).where(eq(matches.lobby_id, lobbyId)).limit(1));
  }
  listMatches(editionId: number) {
    return this.dbRead.select().from(matches).where(eq(matches.edition_id, editionId)).orderBy(asc(matches.scheduledAt));
  }
  updateMatch(id: number, input: UpdateMatchDto) {
    return one(this.dbWrite.update(matches).set(input).where(eq(matches.id, id)).returning());
  }
  patchMatch(id: number, values: Record<string, unknown>) {
    return one(this.dbWrite.update(matches).set(values).where(eq(matches.id, id)).returning());
  }

  upsertTeamScore(input: UpsertTeamScoreDto) {
    return one(this.dbWrite.insert(teamScores).values(input).onConflictDoUpdate({
      target: [teamScores.match_id, teamScores.team_id],
      set: { score: input.score, won: input.won, details: input.details, updatedAt: new Date() },
    }).returning());
  }
  listTeamScores(matchId: number) {
    return this.dbRead.select().from(teamScores).where(eq(teamScores.match_id, matchId));
  }
  async upsertMatchScore(input: UpsertMatchScoreDto): Promise<Entity> {
    const result = await one(this.dbWrite.insert(matchScores).values(input).onConflictDoUpdate({
      target: [matchScores.match_id, matchScores.index, matchScores.team_id],
      set: {
        beatmap_id: input.beatmap_id, score: input.score, mods: input.mods,
        won: input.won, details: input.details, updatedAt: new Date(),
      },
    }).returning());
    if (!result) throw new Error('Unable to upsert match score');
    return result;
  }
  listMatchScores(matchId: number) {
    return this.dbRead.select().from(matchScores).where(eq(matchScores.match_id, matchId)).orderBy(asc(matchScores.index));
  }
  upsertPlayerScore(input: UpsertPlayerScoreDto) {
    return one(this.dbWrite.insert(playerScores).values(input).onConflictDoUpdate({
      target: [playerScores.match_score_id, playerScores.player_id],
      set: {
        score: input.score, accuracy: input.accuracy, combo: input.combo,
        statistics: input.statistics, updatedAt: new Date(),
      },
    }).returning());
  }
  getPlayerScore(matchScoreId: number, playerId: number) {
    return one(this.dbRead.select().from(playerScores).where(and(
      eq(playerScores.match_score_id, matchScoreId),
      eq(playerScores.player_id, playerId),
    )).limit(1));
  }
  importPlayers(editionId: number) {
    return this.dbRead.select({
      player_id: players.id, team_id: players.team_id, osu_id: users.osuId,
    }).from(players).innerJoin(users, eq(players.user_id, users.id))
      .where(and(eq(players.edition_id, editionId), sql`${users.osuId} is not null`))
      .then((rows) => rows.flatMap((row) => row.osu_id ? [{ ...row, osu_id: row.osu_id }] : []));
  }
  emitImportEvent(input: { lobbyId: number; matchId: number; osuMatchId: string; games: number }) {
    return emitDomainEvent(this.dbWrite, {
      aggregateType: 'match',
      aggregateId: String(input.matchId),
      type: 'competition.osu-scores-imported',
      version: 1,
      payload: input,
    });
  }
  createRefereeRelease(input: CreateRefereeReleaseDto) {
    return one(this.dbWrite.insert(refereeReleases).values(input).onConflictDoUpdate({
      target: refereeReleases.match_id,
      set: {
        referee_id: input.referee_id, status: input.status, payload: input.payload,
        releasedAt: input.releasedAt, notes: input.notes, updatedAt: new Date(),
      },
    }).returning());
  }
  updateRefereeRelease(id: number, input: UpdateRefereeReleaseDto) {
    return one(this.dbWrite.update(refereeReleases).set(input).where(eq(refereeReleases.id, id)).returning());
  }
  listRefereeReleases(matchId: number) {
    return this.dbRead.select().from(refereeReleases).where(eq(refereeReleases.match_id, matchId));
  }
}
