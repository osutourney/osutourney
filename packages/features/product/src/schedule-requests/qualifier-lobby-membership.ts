import type { rounds, lobbies as lobbiesTable } from '@osutourney/database';
import type { Handle, ProductSources } from '../sources.js';
import type { LobbyTx, ProductStore } from '../stores.js';
import { asObject, type JsonObject } from '../sheets/team-sheet-fields.js';
import { DomainError } from '@osutourney/domain-kit';
import { lobbyList, readLobbySettings, type LobbySettingsPatch } from '@osutourney/contracts/lobby-settings';

type LobbyRow = typeof lobbiesTable.$inferSelect;

export function isQualifierRound(round: { settings?: unknown; name?: string | null }): boolean {
  const settings = asObject(round.settings);
  const type = String(settings.type ?? settings.roundType ?? '').toLowerCase();
  const code = String(settings.code ?? settings.roundCode ?? round.name ?? '').toLowerCase();
  if (type === 'qualifiers' || code === 'qualifiers') return true;
  return code.includes('qualif');
}

function lobbyTeamIds(settings: unknown): number[] {
  return (lobbyList(settings, 'team_ids') ?? []).filter((value): value is number => typeof value === 'number');
}

function isMultiTeamQualifierLobby(lobby: LobbyRow, round: { settings?: unknown; name?: string | null } | null): boolean {
  if (readLobbySettings(lobby.settings).bracket_node_id != null) return false;
  if (!lobby.round_id || !round) return false;
  return isQualifierRound(round);
}

export async function resolveEditionTeamForUser(
  dbRead: Handle,
  sources: ProductSources,
  editionId: number,
  userId: number,
  explicitTeamId?: number | null,
): Promise<number> {
  if (explicitTeamId != null && explicitTeamId > 0) {
    const team = await sources.team(dbRead, explicitTeamId);
    if (!team || team.edition_id !== editionId) throw DomainError.notFound('Team not found in this edition');
    await assertUserMayActForTeam(dbRead, sources, userId, team.id, editionId);
    return team.id;
  }
  const player = await sources.editionPlayer(dbRead, editionId, userId);
  if (!player?.team_id) throw DomainError.invalid('You are not on a team in this edition');
  const team = await sources.team(dbRead, player.team_id);
  if (!team || team.edition_id !== editionId) {
    throw DomainError.invalid('Team is not part of this edition');
  }
  await assertUserMayActForTeam(dbRead, sources, userId, team.id, editionId);
  return team.id;
}

async function assertUserMayActForTeam(
  dbRead: Handle,
  sources: ProductSources,
  userId: number,
  teamId: number,
  editionId: number,
): Promise<void> {
  const team = await sources.team(dbRead, teamId);
  if (!team || team.edition_id !== editionId) throw DomainError.invalid('Team is not part of this edition');
  if (Number(team.captain_id) === userId) return;
  const roster = await sources.teamPlayers(dbRead, teamId);
  if (roster.some((player) => player.user_id === userId)) return;
  throw DomainError.forbidden('Only team members can manage qualifier lobby placement');
}

export async function findQualifierLobbyContainingTeam(
  dbRead: Handle,
  sources: ProductSources,
  editionId: number,
  teamId: number,
): Promise<LobbyRow | null> {
  const rows = await sources.editionLobbies(dbRead, editionId);
  for (const lobby of rows) {
    if (readLobbySettings(lobby.settings).bracket_node_id != null) continue;
    if (!lobbyTeamIds(lobby.settings).includes(teamId)) continue;
    if (!lobby.round_id) continue;
    const round = await sources.round(dbRead, lobby.round_id);
    if (round && isQualifierRound(round)) return lobby;
  }
  return null;
}

async function loadJoinableLobby(
  tx: Handle,
  sources: ProductSources,
  editionId: number,
  lobbyId: number,
): Promise<{ lobby: LobbyRow; round: typeof rounds.$inferSelect }> {
  const lobby = await sources.lobby(tx, lobbyId);
  if (!lobby || lobby.edition_id !== editionId) throw DomainError.notFound('Lobby not found');
  if (!lobby.round_id) throw DomainError.invalid('Lobby is not tied to a qualifier round');
  const round = await sources.round(tx, lobby.round_id);
  if (!round || !isQualifierRound(round)) throw DomainError.invalid('Only qualifier lobbies accept open joins');
  if (readLobbySettings(lobby.settings).bracket_node_id != null) throw DomainError.invalid('Bracket match lobbies cannot be joined this way');
  const status = String(lobby.status ?? '');
  if (status === 'finished' || status === 'closed' || status === 'forfeit') {
    throw DomainError.invalid('Lobby is no longer open');
  }
  return { lobby, round };
}

export async function updateLobbyTeams(
  tx: Handle,
  sources: ProductSources,
  lobbyId: number,
  teamId: number,
  operation: 'add' | 'remove',
  editionId: number,
): Promise<void> {
  // Locked: two teams joining at once must not overwrite each other or share the last spot.
  const lobby = await sources.lobby(tx, lobbyId, true);
  if (!lobby || lobby.edition_id !== editionId) throw DomainError.notFound('Linked lobby not found');
  const teamIds = lobbyTeamIds(lobby.settings);
  const next = operation === 'add'
    ? [...new Set([...teamIds, teamId])]
    : teamIds.filter((id) => id !== teamId);
  if (operation === 'add') {
    const { max_teams } = readLobbySettings(lobby.settings);
    const max = typeof max_teams === 'number' ? max_teams : null;
    if (max != null && max > 0 && next.length > max) {
      throw DomainError.conflict('Lobby is full');
    }
  }
  const patch: LobbySettingsPatch = { team_ids: next };
  await sources.updateLobby(tx, lobbyId, { settings: { ...asObject(lobby.settings), ...patch } });
}

export async function joinQualifierLobbyMembership(
  store: ProductStore,
  sources: ProductSources,
  input: { edition_id: number; lobby_id: number; team_id: number },
): Promise<LobbyRow> {
  return store.schedule.transaction(async ({ handle: tx, lockTeamLobbies }) => {
    await lockTeamLobbies(input.team_id);
    await loadJoinableLobby(tx, sources, input.edition_id, input.lobby_id);
    const existing = await findQualifierLobbyContainingTeam(tx, sources, input.edition_id, input.team_id);
    if (existing && existing.id !== input.lobby_id) {
      throw DomainError.conflict('Team is already in another qualifier lobby; use switch instead');
    }
    const lobby = await sources.lobby(tx, input.lobby_id);
    if (lobbyTeamIds(lobby?.settings).includes(input.team_id)) return lobby!;
    await updateLobbyTeams(tx, sources, input.lobby_id, input.team_id, 'add', input.edition_id);
    const updated = await sources.lobby(tx, input.lobby_id);
    if (!updated) throw DomainError.notFound('Lobby not found');
    return updated;
  });
}

export async function switchQualifierLobbyMembership(
  store: ProductStore,
  sources: ProductSources,
  /** `from_lobby_id` is accepted from older clients and ignored. */
  input: { edition_id: number; lobby_id: number; team_id: number; from_lobby_id?: number | null },
): Promise<LobbyRow> {
  return store.schedule.transaction((tx) => moveTeamToQualifierLobby(tx, sources, input));
}

/** The switch itself, for callers that already hold a transaction. */
export async function moveTeamToQualifierLobby(
  { handle: tx, lockTeamLobbies }: LobbyTx,
  sources: ProductSources,
  input: { edition_id: number; lobby_id: number; team_id: number },
): Promise<LobbyRow> {
  await lockTeamLobbies(input.team_id);
  await loadJoinableLobby(tx, sources, input.edition_id, input.lobby_id);
  // Where the team really is, whatever the client says it leaves.
  const existing = await findQualifierLobbyContainingTeam(tx, sources, input.edition_id, input.team_id);
  const fromId = existing?.id ?? null;
  if (fromId === input.lobby_id) {
    const same = await sources.lobby(tx, input.lobby_id);
    if (!same) throw DomainError.notFound('Lobby not found');
    return same;
  }
  if (fromId != null) {
    // Only an open qualifier lobby can be left: not a bracket match, nor one already played.
    await loadJoinableLobby(tx, sources, input.edition_id, fromId);
    await updateLobbyTeams(tx, sources, fromId, input.team_id, 'remove', input.edition_id);
  }
  await updateLobbyTeams(tx, sources, input.lobby_id, input.team_id, 'add', input.edition_id);
  const updated = await sources.lobby(tx, input.lobby_id);
  if (!updated) throw DomainError.notFound('Lobby not found');
  return updated;
}