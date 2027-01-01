import { readLobbySettings, type LobbySettings, type LobbySettingsPatch } from '@osutourney/contracts/lobby-settings';
import type {
  CreateBracketDto,
  CreateBracketNodeDto,
  CreateLobbyDto,
  CreateRefereeReleaseDto,
  CreateRoundDto,
  EnsureMatchDto,
  ForfeitSide,
  LobbyRole,
  UpdateBracketDto,
  UpdateLobbyDto,
  UpdateMatchDto,
  UpdateRefereeReleaseDto,
  UpdateRoundDto,
  UpsertMatchScoreDto,
  UpsertPlayerScoreDto,
  UpsertTeamScoreDto,
} from '@osutourney/contracts/competition';
import { DomainError } from '@osutourney/domain-kit';

export * from './group-stage.js';

export type Entity = Record<string, unknown> & { id?: number };
export type BracketNode = Entity & {
  id: number;
  next_node_id?: number | null;
  loser_next_node_id?: number | null;
  state: Record<string, unknown>;
};
export type ImportPlayer = { player_id: number; team_id: number | null; osu_id: string };
export type LobbyStaffPatch = Record<string, number | number[] | null>;

export interface RoundRepository {
  create(input: CreateRoundDto): Promise<Entity | undefined>;
  get(id: number): Promise<Entity | undefined>;
  listByPhase(phaseId: number): Promise<Entity[]>;
  listByDivision(divisionId: number): Promise<Entity[]>;
  listByEdition(editionId: number): Promise<Entity[]>;
  update(id: number, input: UpdateRoundDto): Promise<Entity | undefined>;
  delete(id: number): Promise<Entity | undefined>;
}

export interface BracketRepository {
  create(input: CreateBracketDto): Promise<Entity | undefined>;
  get(id: number): Promise<Entity | undefined>;
  listByPhase(phaseId: number): Promise<Entity[]>;
  listByDivision(divisionId: number): Promise<Entity[]>;
  update(id: number, input: UpdateBracketDto): Promise<Entity | undefined>;
  delete(id: number): Promise<Entity | undefined>;
  createNode(input: CreateBracketNodeDto): Promise<BracketNode | undefined>;
  getNode(id: number): Promise<BracketNode | undefined>;
  listNodesByBracket(bracketId: number): Promise<BracketNode[]>;
  updateNodeState(id: number, state: Record<string, unknown>): Promise<BracketNode | undefined>;
}

/** Optional Bancho IRC / multiplayer invite adapter — stub when unavailable. */
export interface BanchoInvitePort {
  invitePlayer?(
    lobbyExternalId: string,
    osuId: string,
  ): Promise<{ invited: boolean; stub?: boolean; detail?: string; event_id?: string }>;
}

/** Screening gate used by Bancho invite / score import asserts. */
export interface ScreeningGate {
  getPlayer(playerId: number): Promise<{
    id: number;
    status: string;
    edition_id?: number;
    osu_id?: string | null;
  } | undefined>;
}

/** Optional osu! API client used to fetch match JSON for Nest-style import-scores. */
export interface OsuMatchFetcher {
  getMatch(matchId: string): Promise<unknown>;
}

export interface CompetitionRepository {
  /** Runs `work` in a transaction that no other request on the lobby overlaps. */
  withLobbyLock?<T>(lobbyId: number, work: (repo: CompetitionRepository) => Promise<T>): Promise<T>;
  createLobby(input: CreateLobbyDto): Promise<Entity | undefined>;
  getLobby(id: number): Promise<Entity | undefined>;
  /** Players per side set by the round or the edition of the lobby. */
  lineupSize(lobbyId: number): Promise<number | undefined>;
  listLobbies(editionId: number): Promise<Entity[]>;
  listLobbiesByBracketNode(nodeId: number): Promise<Entity[]>;
  updateLobby(id: number, input: UpdateLobbyDto): Promise<Entity | undefined>;
  deleteLobby(id: number): Promise<Entity | undefined>;
  patchLobby(id: number, values: Record<string, unknown>): Promise<Entity | undefined>;
  patchLobbySettings(id: number, values: LobbySettingsPatch): Promise<Entity | undefined>;
  /** For lists (staff, teams): `change` sees the settings with the row locked until they are saved. */
  changeLobbySettings(id: number, change: (settings: unknown) => LobbySettingsPatch): Promise<Entity | undefined>;
  ensureMatch(lobbyId: number, input?: EnsureMatchDto): Promise<Entity>;
  getMatch(id: number): Promise<Entity | undefined>;
  getMatchByLobby(lobbyId: number): Promise<Entity | undefined>;
  listMatches(editionId: number): Promise<Entity[]>;
  updateMatch(id: number, input: UpdateMatchDto): Promise<Entity | undefined>;
  patchMatch(id: number, values: Record<string, unknown>): Promise<Entity | undefined>;
  /** Writes only these keys of `matches.result`, so writers of other keys never undo each other. */
  mergeMatchResult(id: number, values: Record<string, unknown>): Promise<Entity | undefined>;
  upsertTeamScore(input: UpsertTeamScoreDto): Promise<Entity | undefined>;
  listTeamScores(matchId: number): Promise<Entity[]>;
  upsertMatchScore(input: UpsertMatchScoreDto): Promise<Entity>;
  listMatchScores(matchId: number): Promise<Entity[]>;
  /** Team score and winner of a map again, from the scores of its players. */
  recountMap(matchScoreId: number): Promise<void>;
  upsertPlayerScore(input: UpsertPlayerScoreDto): Promise<Entity | undefined>;
  getPlayerScore(matchScoreId: number, playerId: number): Promise<Entity | undefined>;
  importPlayers(editionId: number): Promise<ImportPlayer[]>;
  emitImportEvent(input: { lobbyId: number; matchId: number; osuMatchId: string; games: number }): Promise<void>;
  createRefereeRelease(input: CreateRefereeReleaseDto): Promise<Entity | undefined>;
  updateRefereeRelease(id: number, input: UpdateRefereeReleaseDto): Promise<Entity | undefined>;
  listRefereeReleases(matchId: number): Promise<Entity[]>;
}

export function propagatedState(
  current: BracketNode,
  target: BracketNode,
  winnerTeamId: number,
  loser = false,
): Record<string, unknown> {
  const source = current.state;
  const home = source.home_team_id;
  const away = source.away_team_id;
  const losingTeamId = home === winnerTeamId ? away : home;
  const teamId = loser ? losingTeamId : winnerTeamId;
  if (typeof teamId !== 'number') throw DomainError.invalid('Bracket node does not contain both teams');

  const state = { ...target.state };
  const preferredSlot = loser ? source.loser_next_slot : source.next_slot;
  if (preferredSlot === 'home' || preferredSlot === 'away') {
    state[`${preferredSlot}_team_id`] = teamId;
    return state;
  }
  // The same match again (a correction, or closed twice) replaces its team instead of adding another.
  if (state.home_team_id && [home, away].includes(state.home_team_id)) state.home_team_id = teamId;
  else if (state.away_team_id && [home, away].includes(state.away_team_id)) state.away_team_id = teamId;
  else if (!state.home_team_id) state.home_team_id = teamId;
  else if (!state.away_team_id) state.away_team_id = teamId;
  else throw DomainError.conflict('Target bracket node has no open team slot');
  return state;
}

/** `side` is the forfeiting (losing) side; the opposite team wins. */
export function resolveForfeitWinner(
  homeTeamId: number | null | undefined,
  awayTeamId: number | null | undefined,
  side: ForfeitSide,
): number {
  if (typeof homeTeamId !== 'number' || typeof awayTeamId !== 'number') {
    throw DomainError.invalid('Both teams are required to resolve a forfeit');
  }
  return side === 'home' ? awayTeamId : homeTeamId;
}

export function asLobbySettings(value: unknown): LobbySettings {
  return readLobbySettings(value);
}

function staffIds(settings: Record<string, unknown>, role: LobbyRole): number[] {
  const key = `${role}_ids`;
  const raw = settings[key];
  if (Array.isArray(raw)) return raw.filter((id): id is number => typeof id === 'number');
  const singular = settings[`${role}_id`];
  return typeof singular === 'number' ? [singular] : [];
}

/** Join/leave staff slots while keeping legacy singular `*_id` in sync. */
export function lobbyStaffPatch(
  settings: Record<string, unknown>,
  role: LobbyRole,
  userId: number,
  mode: 'join' | 'leave' | 'assign' | 'primary' | 'clear',
): LobbyStaffPatch {
  if (mode === 'clear') {
    return { [`${role}_id`]: null, [`${role}_ids`]: [] };
  }

  const current = staffIds(settings, role);
  let next: number[];
  // The first one of a role is its main person; the others are substitutes.
  if (mode === 'primary') next = [userId, ...current.filter((id) => id !== userId)];
  else if (mode === 'assign' || mode === 'join') next = current.includes(userId) ? current : [...current, userId];
  else next = current.filter((id) => id !== userId);

  return {
    [`${role}_id`]: next[0] ?? null,
    [`${role}_ids`]: next,
  };
}

/**
 * Who a raw settings write would newly put in a role. The role routes are not the only way in:
 * creating or editing a lobby writes `settings` too.
 */
export function addedLobbyStaff(
  current: Record<string, unknown>,
  next: Record<string, unknown>,
): { role: LobbyRole; userId: number }[] {
  return (['referee', 'streamer', 'caster'] as const).flatMap((role) => {
    const held = new Set(staffIds(current, role));
    return [...new Set(staffIds(next, role))]
      .filter((userId) => !held.has(userId))
      .map((userId) => ({ role, userId }));
  });
}

export function lobbyBracketNodeId(lobby: Entity, match?: Entity): number | undefined {
  if (typeof match?.bracket_node_id === 'number') return match.bracket_node_id;
  const settings = asLobbySettings(lobby.settings);
  return typeof settings.bracket_node_id === 'number' ? settings.bracket_node_id : undefined;
}

export function lobbyMode(lobby: Entity, node?: BracketNode): 'sync' | 'async' {
  const settings = asLobbySettings(lobby.settings);
  const fromLobby = settings.mode ?? settings.lobby_mode;
  if (fromLobby === 'async' || fromLobby === 'sync') return fromLobby;
  const fromNode = node?.state.mode ?? node?.state.lobby_mode;
  if (fromNode === 'async' || fromNode === 'sync') return fromNode;
  return 'sync';
}

/** Nest playingSide blue/red mapped onto home/away for dual-lobby gates. */
export function lobbyPlayingSide(lobby: Entity): 'home' | 'away' | undefined {
  const settings = asLobbySettings(lobby.settings);
  const raw = settings.playing_side ?? settings.playingSide;
  if (raw === 'home' || raw === 'away') return raw;
  if (raw === 'blue' || raw === 'red') return raw === 'blue' ? 'home' : 'away';
  return undefined;
}

/**
 * Async dual-lobby gate: both home and away sibling lobbies must exist and be closed.
 * Sync lobbies always report ready.
 */
export function asyncLobbiesReadyToAdvance(
  siblings: Entity[],
  mode: 'sync' | 'async' = 'async',
): boolean {
  if (mode !== 'async') return true;
  const hasHome = siblings.some((lobby) => lobbyPlayingSide(lobby) === 'home');
  const hasAway = siblings.some((lobby) => lobbyPlayingSide(lobby) === 'away');
  if (!hasHome || !hasAway) return false;
  return siblings.every((lobby) => lobby.status === 'closed' || lobby.status === 'forfeit');
}

export function isPlayerScreened(player: { status?: string } | null | undefined): boolean {
  return player?.status === 'screened';
}

export function assertNotScreened(player: { status?: string } | null | undefined): void {
  if (isPlayerScreened(player)) throw DomainError.invalid('Player is screened');
}

export * from './osu-match-normalize.js';
export * from './qualifier-standings.js';
export * from './seed-breakdown.js';
export * from './seeding-methods.js';
export * from './round-status.js';

export {
  canAdvanceDualLobbyGroup,
  dualLobbyPairId,
  isLobbyClosedForAdvance,
  type LobbyGateRow,
} from './dual-lobby.js';
