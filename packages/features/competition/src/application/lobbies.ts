import type { AuditWriter } from '@osutourney/audit';
import { parseEntityId } from '@osutourney/contracts/ids';
import { mergeMatchMeta } from '@osutourney/contracts/match-meta';
import type {
  CreateLobbyDto,
  CreateRefereeReleaseDto,
  EnsureMatchDto,
  ForfeitSide,
  LobbyForfeitDto,
  LobbyRole,
  ScheduleLobbyDto,
  UpdateLobbyDto,
  UpdateMatchDto,
  UpdateRefereeReleaseDto,
  UpsertMatchScoreDto,
  UpsertPlayerScoreDto,
  UpsertTeamScoreDto,
} from '@osutourney/contracts/competition';
import type { PatchMatchMetaDto } from '@osutourney/contracts/match-meta';
import {
  asLobbySettings, assertNotScreened, lobbyStaffPatch,
  resolveForfeitWinner,
  type BanchoInvitePort, type BracketRepository, type CompetitionRepository, type ScreeningGate,
} from '../domain/index.js';
import { forfeitLobbyNode, settleLobbyResult } from './match-result.js';
import { DomainError } from '@osutourney/domain-kit';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';

async function mutate(
  audit: AuditWriter, action: string, entityType: string, operation: () => Promise<unknown>, actor_id?: string,
) {
  const result = await operation();
  const entityId = typeof result === 'object' && result && 'id' in result ? String(result.id) : undefined;
  await audit({ actor_id, action, entityType, entityId, after: result });
  return result;
}

export const getLobby = (repo: CompetitionRepository, id: number) => repo.getLobby(id);
export const listLobbies = (repo: CompetitionRepository, editionId: number) => repo.listLobbies(editionId);
export const createLobby = (repo: CompetitionRepository, audit: AuditWriter, input: CreateLobbyDto, actor?: string) =>
  mutate(audit, 'lobby.create', 'lobby', () => repo.createLobby(input), actor);
export const updateLobby = (repo: CompetitionRepository, audit: AuditWriter, id: number, input: UpdateLobbyDto, actor?: string) =>
  mutate(audit, 'lobby.update', 'lobby', () => repo.updateLobby(id, input), actor);
export const deleteLobby = (repo: CompetitionRepository, audit: AuditWriter, id: number, actor?: string) =>
  mutate(audit, 'lobby.delete', 'lobby', () => repo.deleteLobby(id), actor);
export const closeLobby = (repo: CompetitionRepository, audit: AuditWriter, id: number, actor?: string) =>
  mutate(audit, 'lobby.close', 'lobby', () => repo.patchLobby(id, { status: 'closed', endedAt: new Date() }), actor);
export const lockLobbyScores = (repo: CompetitionRepository, audit: AuditWriter, id: number, actor?: string) =>
  mutate(audit, 'lobby.lock-scores', 'lobby', () => repo.patchLobbySettings(id, { scoresLocked: true }), actor);
export const unlockLobbyScores = (repo: CompetitionRepository, audit: AuditWriter, id: number, actor?: string) =>
  mutate(audit, 'lobby.unlock-scores', 'lobby', () => repo.patchLobbySettings(id, { scoresLocked: false }), actor);
export const scheduleLobby = (
  repo: CompetitionRepository, audit: AuditWriter, id: number, input: ScheduleLobbyDto, actor?: string,
) => mutate(audit, 'lobby.schedule', 'lobby', () => repo.patchLobby(id, {
  scheduledAt: input.scheduledAt,
  status: 'scheduled',
}), actor);

async function patchStaff(
  repo: CompetitionRepository,
  audit: AuditWriter,
  id: number,
  role: LobbyRole,
  userId: number | undefined,
  mode: 'join' | 'leave' | 'assign' | 'primary' | 'clear',
  actor?: string,
) {
  const lobby = await repo.getLobby(id);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  return mutate(audit, `lobby.${mode}-${role}`, 'lobby', () => repo.changeLobbySettings(
    id, (settings) => lobbyStaffPatch(asLobbySettings(settings), role, userId ?? 0, mode),
  ), actor);
}

export function assignLobbyRole(
  repo: CompetitionRepository, audit: AuditWriter, id: number,
  role: LobbyRole, userId: number, actor?: string, primary?: boolean,
) {
  return patchStaff(repo, audit, id, role, userId, primary ? 'primary' : 'assign', actor);
}
export function joinLobbyStaff(
  repo: CompetitionRepository, audit: AuditWriter, id: number,
  role: LobbyRole, userId: number, actor?: string,
) {
  return patchStaff(repo, audit, id, role, userId, 'join', actor);
}
export function leaveLobbyStaff(
  repo: CompetitionRepository, audit: AuditWriter, id: number,
  role: LobbyRole, userId: number, actor?: string,
) {
  return patchStaff(repo, audit, id, role, userId, 'leave', actor);
}
export function clearLobbyRole(
  repo: CompetitionRepository, audit: AuditWriter, id: number, role: LobbyRole, actor?: string,
) {
  return patchStaff(repo, audit, id, role, undefined, 'clear', actor);
}
export const clearLobbyRoles = (repo: CompetitionRepository, audit: AuditWriter, id: number, actor?: string) =>
  mutate(audit, 'lobby.clear-roles', 'lobby', () => repo.patchLobbySettings(id, {
    referee_id: null, streamer_id: null, caster_id: null,
    referee_ids: [], streamer_ids: [], caster_ids: [],
  }), actor);

function lobbyTeamIds(settings: Record<string, unknown>): number[] {
  const raw = settings.team_ids;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((value) => {
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
      }
      return null;
    })
    .filter((id): id is number => id != null && id > 0);
}

/** Staff: add a team to a qualifier lobby `settings.team_ids` (moves off other edition lobbies). */
export async function addLobbyTeam(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  teamId: number,
  actor?: string,
) {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  const settings = asLobbySettings(lobby.settings);
  const current = lobbyTeamIds(settings);
  if (current.includes(teamId)) return lobby;

  const max = typeof settings.max_teams === 'number' ? settings.max_teams : null;
  const assertSpot = (ids: number[]) => {
    if (max != null && max > 0 && ids.length >= max) throw DomainError.conflict('Lobby is full');
  };
  assertSpot(current);

  const editionId = typeof lobby.edition_id === 'number' ? lobby.edition_id : null;
  if (editionId != null) {
    const siblings = await repo.listLobbies(editionId);
    for (const sibling of siblings) {
      const siblingId = typeof sibling.id === 'number' ? sibling.id : Number(sibling.id);
      if (!Number.isFinite(siblingId) || siblingId === lobbyId) continue;
      const siblingSettings = asLobbySettings(sibling.settings);
      const ids = lobbyTeamIds(siblingSettings);
      if (!ids.includes(teamId)) continue;
      await repo.changeLobbySettings(siblingId, (stored) => ({
        team_ids: lobbyTeamIds(asLobbySettings(stored)).filter((id) => id !== teamId),
      }));
    }
  }

  return mutate(
    audit,
    'lobby.add-team',
    'lobby',
    () => repo.changeLobbySettings(lobbyId, (stored) => {
      const ids = lobbyTeamIds(asLobbySettings(stored));
      if (ids.includes(teamId)) return {};
      // Again, locked: two teams added at once must not share the last spot.
      assertSpot(ids);
      return { team_ids: [...ids, teamId] };
    }),
    actor,
  );
}

/** Staff: remove a team from a qualifier lobby `settings.team_ids`. */
export async function removeLobbyTeam(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  teamId: number,
  actor?: string,
) {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  const settings = asLobbySettings(lobby.settings);
  const current = lobbyTeamIds(settings);
  if (!current.includes(teamId)) return lobby;
  return mutate(
    audit,
    'lobby.remove-team',
    'lobby',
    () => repo.changeLobbySettings(lobbyId, (stored) => ({
      team_ids: lobbyTeamIds(asLobbySettings(stored)).filter((id) => id !== teamId),
    })),
    actor,
  );
}

async function resolveLobbyForfeitWinner(
  repo: CompetitionRepository,
  lobbyId: number,
  input: LobbyForfeitDto,
): Promise<number> {
  if (input.winner_team_id) return input.winner_team_id;
  if (!input.side) throw DomainError.invalid('winner_team_id or side is required');

  const match = await repo.getMatchByLobby(lobbyId) ?? await repo.ensureMatch(lobbyId);
  const home = typeof match.home_team_id === 'number' ? match.home_team_id : undefined;
  const away = typeof match.away_team_id === 'number' ? match.away_team_id : undefined;
  if (home && away) return resolveForfeitWinner(home, away, input.side);

  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  const settings = asLobbySettings(lobby.settings);
  return resolveForfeitWinner(
    typeof settings.home_team_id === 'number' ? settings.home_team_id : home,
    typeof settings.away_team_id === 'number' ? settings.away_team_id : away,
    input.side,
  );
}

export async function forfeitLobby(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  input: LobbyForfeitDto | string,
  actor?: string,
  /** With it, the forfeit also decides the bracket node of the lobby. */
  brackets?: BracketRepository,
) {
  const dto: LobbyForfeitDto = typeof input === 'string'
    ? { winner_team_id: parseEntityId(input) ?? undefined }
    : input;
  const winnerTeamId = await resolveLobbyForfeitWinner(repo, lobbyId, dto);
  const match = await repo.ensureMatch(lobbyId);
  if (!match.id) throw DomainError.conflict('Match has no id');
  if (match.winner_team_id != null && match.winner_team_id !== winnerTeamId) {
    throw DomainError.conflict('The match already has another winner');
  }
  const teams = [match.home_team_id, match.away_team_id].filter((id) => id != null);
  if (teams.length === 2 && !teams.includes(winnerTeamId)) {
    throw DomainError.invalid('Winner must be a team in the match');
  }
  if (brackets) {
    const lobby = await repo.getLobby(lobbyId);
    if (lobby) await forfeitLobbyNode(repo, brackets, audit, lobby, match, winnerTeamId, actor);
  }
  await repo.patchLobby(lobbyId, { status: 'forfeit', endedAt: new Date() });
  return mutate(audit, 'lobby.forfeit', 'match', () => repo.patchMatch(match.id!, {
    status: 'completed',
    winner_team_id: winnerTeamId,
    endedAt: new Date(),
    result: { ...asLobbySettings(match.result), forfeit: true, side: dto.side ?? null },
  }), actor);
}

export async function closeLobbyAndAdvance(
  competition: CompetitionRepository,
  brackets: BracketRepository,
  audit: AuditWriter,
  lobbyId: number,
  actor?: string,
) {
  const lobby = await competition.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  if (typeof lobby.edition_id !== 'number') throw DomainError.conflict('Lobby has no edition');
  const closed = await competition.patchLobby(lobbyId, { status: 'closed', endedAt: new Date() });
  await competition.patchLobbySettings(lobbyId, { scoresLocked: true });

  const outcome = await settleLobbyResult(competition, brackets, audit, lobbyId, actor);
  await audit({
    actor_id: actor,
    action: outcome.advanced ? 'lobby.close-and-advance' : 'lobby.close',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: { lobby: closed, ...outcome },
  });
  return { lobby: closed, ...outcome };
}

/**
 * Nest `POST lobbies/:id/bancho-invite` — screening assert + optional Bancho invite stub.
 */
export async function assertBanchoInvite(
  competition: CompetitionRepository,
  screening: ScreeningGate,
  audit: AuditWriter,
  lobbyId: number,
  playerId: number,
  actor?: string,
  bancho?: BanchoInvitePort,
) {
  const lobby = await competition.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  const player = await screening.getPlayer(playerId);
  if (!player) throw DomainError.notFound('Player not found');
  assertNotScreened(player);

  let invite: { invited: boolean; stub?: boolean; detail?: string; event_id?: string } = {
    invited: false,
    stub: true,
  };
  const externalId = typeof lobby.externalId === 'string' ? lobby.externalId : undefined;
  const osuId = player.osu_id?.trim();
  if (bancho?.invitePlayer && externalId && osuId) {
    try {
      invite = await bancho.invitePlayer(externalId, osuId);
    } catch (error) {
      invite = {
        invited: false,
        stub: true,
        detail: error instanceof Error ? error.message : 'bancho_unavailable',
      };
    }
  } else if (bancho?.invitePlayer && externalId && !osuId) {
    invite = { invited: false, stub: true, detail: 'player_missing_osu_id' };
  }

  const result = {
    ok: true as const,
    lobby_id: lobbyId,
    player_id: playerId,
    osu_id: osuId ?? null,
    event_id: invite.event_id ?? null,
    bancho: invite,
  };
  await audit({
    actor_id: actor,
    action: 'lobby.bancho-invite',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: result,
    metadata: { edition_id: lobby.edition_id },
  });
  return result;
}

/**
 * Nest `POST lobbies/:id/bancho-addref` — enqueue `!mp addref`.
 */
export async function assertBanchoAddref(
  competition: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  input: { osu_id?: number; username?: string },
  actor?: string,
  enqueue?: (externalId: string) => Promise<{ event_id: string }>,
) {
  const lobby = await competition.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  const externalId = typeof lobby.externalId === 'string' ? lobby.externalId : undefined;
  if (!externalId) throw DomainError.conflict('Lobby has no Bancho MP id');
  const target = input.osu_id ?? input.username;
  if (!target) throw DomainError.invalid('osu_id or username is required');

  let event_id: string | null = null;
  let detail: string | undefined;
  if (enqueue) {
    const queued = await enqueue(externalId);
    event_id = queued.event_id;
    detail = 'queued_irc';
  } else {
    detail = 'bancho_unavailable';
  }

  const result = {
    ok: true as const,
    lobby_id: lobbyId,
    osu_id: input.osu_id ?? null,
    username: input.username ?? null,
    event_id,
    bancho: { added: Boolean(event_id), detail },
  };
  await audit({
    actor_id: actor,
    action: 'lobby.bancho-addref',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: result,
    metadata: { edition_id: lobby.edition_id },
  });
  return result;
}

/**
 * Nest `POST lobbies/:id/bancho-failover` — reclaim sticky owner to dispatch.
 */
export async function assertBanchoFailover(
  competition: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  input: { worker_id?: number } | undefined,
  actor: string | undefined,
  reclaim: (lobbyId: number) => Promise<{ event_id: string; previousOwner: string | null }>,
) {
  const lobby = await competition.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  const reclaimed = await reclaim(lobbyId);
  const result = {
    ok: true as const,
    lobby_id: lobbyId,
    event_id: reclaimed.event_id,
    previous_owner: reclaimed.previousOwner,
    requested_worker_id: input?.worker_id ?? null,
  };
  await audit({
    actor_id: actor,
    action: 'lobby.bancho-failover',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: result,
    metadata: { edition_id: lobby.edition_id },
  });
  return result;
}

export const ensureMatch = (repo: CompetitionRepository, audit: AuditWriter, lobbyId: number, input?: EnsureMatchDto, actor?: string) =>
  mutate(audit, 'match.ensure', 'match', () => repo.ensureMatch(lobbyId, input), actor);
export const getMatch = (repo: CompetitionRepository, id: number) => repo.getMatch(id);
export const getMatchByLobby = (repo: CompetitionRepository, lobbyId: number) => repo.getMatchByLobby(lobbyId);
export const listMatches = (repo: CompetitionRepository, editionId: number) => repo.listMatches(editionId);
export const updateMatch = (
  repo: CompetitionRepository, audit: AuditWriter, id: number, input: UpdateMatchDto, actor?: string,
) => mutate(audit, 'match.update', 'match', () => repo.updateMatch(id, input), actor);
/** Stream/VOD links, event label and hidden flag live inside `matches.result`. */
export async function patchMatchMeta(
  repo: CompetitionRepository, audit: AuditWriter, id: number, patch: PatchMatchMetaDto, actor?: string,
) {
  const match = await repo.getMatch(id);
  if (!match) throw DomainError.notFound('Match not found');
  return mutate(audit, 'match.meta.update', 'match', () => repo.patchMatch(id, {
    result: mergeMatchMeta(match.result, patch),
  }), actor);
}
export const scheduleMatch = (
  repo: CompetitionRepository, audit: AuditWriter, id: number, scheduledAt: Date, actor?: string,
) => mutate(audit, 'match.schedule', 'match', () => repo.patchMatch(id, {
  scheduledAt,
  status: 'scheduled',
}), actor);

export const upsertTeamScore = (repo: CompetitionRepository, audit: AuditWriter, input: UpsertTeamScoreDto, actor?: string) =>
  mutate(audit, 'team-score.upsert', 'team-score', () => repo.upsertTeamScore(input), actor);
export const listTeamScores = (repo: CompetitionRepository, matchId: number) => repo.listTeamScores(matchId);
export const upsertMatchScore = (repo: CompetitionRepository, audit: AuditWriter, input: UpsertMatchScoreDto, actor?: string) =>
  mutate(audit, 'match-score.upsert', 'match-score', () => repo.upsertMatchScore(input), actor);
export const listMatchScores = (repo: CompetitionRepository, matchId: number) => repo.listMatchScores(matchId);
export const upsertPlayerScore = (repo: CompetitionRepository, audit: AuditWriter, input: UpsertPlayerScoreDto, actor?: string) =>
  mutate(audit, 'player-score.upsert', 'player-score', () => savePlayerScore(repo, input), actor);

/** A score written by staff also changes the team score and who won the map. */
async function savePlayerScore(repo: CompetitionRepository, input: UpsertPlayerScoreDto) {
  const saved = await repo.upsertPlayerScore(input);
  await repo.recountMap(input.match_score_id);
  return saved;
}

/**
 * Staff score override — persists raw score and flags `statistics.staffOverride: true`
 * so import/autoref paths never re-multiply this row.
 */
export async function patchPlayerScoreOverride(
  repo: CompetitionRepository,
  audit: AuditWriter,
  matchScoreId: number,
  playerId: number,
  input: {
    score: number;
    accuracy?: number | null;
    combo?: number | null;
    statistics?: Record<string, unknown>;
  },
  actor?: string,
) {
  const existing = await repo.getPlayerScore(matchScoreId, playerId);
  const prevStats = existing?.statistics && typeof existing.statistics === 'object'
    ? existing.statistics as Record<string, unknown>
    : {};
  const statistics = {
    ...prevStats,
    ...(input.statistics ?? {}),
    staffOverride: true,
  };
  return mutate(audit, 'player-score.staff-override', 'player-score', () => savePlayerScore(repo, {
    match_score_id: matchScoreId,
    player_id: playerId,
    score: input.score,
    accuracy: input.accuracy ?? (typeof existing?.accuracy === 'number' ? existing.accuracy : null),
    combo: input.combo ?? (typeof existing?.combo === 'number' ? existing.combo : null),
    statistics,
  }), actor);
}

export function getLobbyStandings(lobby: Record<string, unknown> | { settings?: unknown }) {
  const settings = readLobbySettings(lobby.settings);
  return {
    standings: settings.standings ?? [],
  };
}

export function getLobbyAutorefSnapshot(
  lobby: Record<string, unknown> | { settings?: unknown },
  match?: Record<string, unknown> | { result?: unknown } | null,
) {
  const settings = readLobbySettings(lobby.settings);
  const result = match?.result && typeof match.result === 'object'
    ? match.result as Record<string, unknown>
    : {};
  const snap = (settings.autoref_snapshot ?? result.autoref) as Record<string, unknown> | undefined;
  return {
    enabled: settings.autorefereeEnabled === true,
    phase: snap?.phase ?? null,
    score: snap?.score ?? null,
    mapsPlayed: snap?.mapsPlayed ?? null,
    qualReplayQueue: snap?.qualReplayQueue ?? [],
    mpId: snap?.mpId ?? null,
    channel: snap?.channel ?? null,
    url: snap?.url ?? null,
    awaitingScoreApply: snap?.awaitingScoreApply ?? false,
    awaitingScoreSince: snap?.awaitingScoreSince ?? null,
    updatedAt: snap?.updatedAt ?? null,
    held: snap?.held === true,
    heldBy: snap?.heldBy ?? null,
    last_autoref_score: settings.last_autoref_score ?? null,
  };
}

/**
 * Persist whether this lobby should use autoreferee / IRC warmup.
 * Starting the Bancho FSM (`start_auto_ref`) is left to the API layer when `start` is true.
 */
export async function setLobbyAutorefereeEnabled(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  enabled: boolean,
  actor?: string,
) {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) throw DomainError.notFound('Lobby not found');
  const updated = await mutate(
    audit,
    enabled ? 'lobby.autoreferee-enable' : 'lobby.autoreferee-disable',
    'lobby',
    () => repo.patchLobbySettings(lobbyId, { autorefereeEnabled: enabled }),
    actor,
  );
  return {
    lobby: updated,
    enabled,
    edition_id: typeof lobby.edition_id === 'number' ? lobby.edition_id : Number(lobby.edition_id),
  };
}

export const createRefereeRelease = (
  repo: CompetitionRepository, audit: AuditWriter, input: CreateRefereeReleaseDto, actor?: string,
) => mutate(audit, 'referee-release.create', 'referee-release', () => repo.createRefereeRelease(input), actor);
export const updateRefereeRelease = (
  repo: CompetitionRepository, audit: AuditWriter, id: number, input: UpdateRefereeReleaseDto, actor?: string,
) => mutate(audit, 'referee-release.update', 'referee-release', () => repo.updateRefereeRelease(id, input), actor);
export const publishRefereeRelease = (
  repo: CompetitionRepository, audit: AuditWriter, id: number, actor?: string,
) => mutate(audit, 'referee-release.publish', 'referee-release', () => repo.updateRefereeRelease(id, {
  status: 'released',
  releasedAt: new Date(),
}), actor);
export const listRefereeReleases = (repo: CompetitionRepository, matchId: number) => repo.listRefereeReleases(matchId);

export type { ForfeitSide, LobbyRole };
