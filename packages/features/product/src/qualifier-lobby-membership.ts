import { updateLobbyRow } from '@osutourney/competition';
import type { DbPair } from '@osutourney/database';
import { lobbies, players, rounds, teams, type lobbies as lobbiesTable, type Database } from '@osutourney/database';
import { and, eq, sql } from 'drizzle-orm';
import { asObject, type JsonObject } from './team-sheet-fields.js';
import { DomainError } from '@osutourney/domain-kit';

type LobbyRow = typeof lobbiesTable.$inferSelect;
type Transaction = Parameters<Parameters<DbPair['dbWrite']['transaction']>[0]>[0];

export function isQualifierRound(round: { settings?: unknown; name?: string | null }): boolean {
  const settings = asObject(round.settings);
  const type = String(settings.type ?? settings.roundType ?? '').toLowerCase();
  const code = String(settings.code ?? settings.roundCode ?? round.name ?? '').toLowerCase();
  if (type === 'qualifiers' || code === 'qualifiers') return true;
  return code.includes('qualif');
}

function lobbyTeamIds(settings: JsonObject): number[] {
  return Array.isArray(settings.team_ids)
    ? settings.team_ids.filter((value): value is number => typeof value === 'number')
    : [];
}

function isMultiTeamQualifierLobby(lobby: LobbyRow, round: { settings?: unknown; name?: string | null } | null): boolean {
  const settings = asObject(lobby.settings);
  if (settings.bracket_node_id != null) return false;
  if (!lobby.round_id || !round) return false;
  return isQualifierRound(round);
}

export async function resolveEditionTeamForUser(
  dbRead: DbPair['dbRead'],
  editionId: number,
  userId: number,
  explicitTeamId?: number | null,
): Promise<number> {
  if (explicitTeamId != null && explicitTeamId > 0) {
    const [team] = await dbRead.select().from(teams)
      .where(and(eq(teams.id, explicitTeamId), eq(teams.edition_id, editionId))).limit(1);
    if (!team) throw DomainError.notFound('Team not found in this edition');
    await assertUserMayActForTeam(dbRead, userId, team.id, editionId);
    return team.id;
  }
  const [player] = await dbRead.select().from(players)
    .where(and(eq(players.edition_id, editionId), eq(players.user_id, userId))).limit(1);
  if (!player?.team_id) throw DomainError.invalid('You are not on a team in this edition');
  const team = await dbRead.select().from(teams)
    .where(eq(teams.id, player.team_id)).limit(1).then((rows) => rows[0]);
  if (!team || team.edition_id !== editionId) {
    throw DomainError.invalid('Team is not part of this edition');
  }
  await assertUserMayActForTeam(dbRead, userId, team.id, editionId);
  return team.id;
}

async function assertUserMayActForTeam(
  dbRead: DbPair['dbRead'],
  userId: number,
  teamId: number,
  editionId: number,
): Promise<void> {
  const [team] = await dbRead.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team || team.edition_id !== editionId) throw DomainError.invalid('Team is not part of this edition');
  if (Number(team.captain_id) === userId) return;
  const [player] = await dbRead.select().from(players)
    .where(and(eq(players.team_id, teamId), eq(players.user_id, userId))).limit(1);
  if (player) return;
  throw DomainError.forbidden('Only team members can manage qualifier lobby placement');
}

export async function findQualifierLobbyContainingTeam(
  dbRead: Pick<DbPair['dbRead'], 'select'>,
  editionId: number,
  teamId: number,
): Promise<LobbyRow | null> {
  const rows = await dbRead.select().from(lobbies).where(eq(lobbies.edition_id, editionId));
  for (const lobby of rows) {
    const settings = asObject(lobby.settings);
    if (settings.bracket_node_id != null) continue;
    if (!lobbyTeamIds(settings).includes(teamId)) continue;
    if (!lobby.round_id) continue;
    const [round] = await dbRead.select().from(rounds).where(eq(rounds.id, lobby.round_id)).limit(1);
    if (round && isQualifierRound(round)) return lobby;
  }
  return null;
}

async function loadJoinableLobby(
  tx: Transaction,
  editionId: number,
  lobbyId: number,
): Promise<{ lobby: LobbyRow; round: typeof rounds.$inferSelect }> {
  const [lobby] = await tx.select().from(lobbies).where(eq(lobbies.id, lobbyId)).limit(1);
  if (!lobby || lobby.edition_id !== editionId) throw DomainError.notFound('Lobby not found');
  if (!lobby.round_id) throw DomainError.invalid('Lobby is not tied to a qualifier round');
  const [round] = await tx.select().from(rounds).where(eq(rounds.id, lobby.round_id)).limit(1);
  if (!round || !isQualifierRound(round)) throw DomainError.invalid('Only qualifier lobbies accept open joins');
  const settings = asObject(lobby.settings);
  if (settings.bracket_node_id != null) throw DomainError.invalid('Bracket match lobbies cannot be joined this way');
  const status = String(lobby.status ?? '');
  if (status === 'finished' || status === 'closed' || status === 'forfeit') {
    throw DomainError.invalid('Lobby is no longer open');
  }
  return { lobby, round };
}

export async function updateLobbyTeams(
  tx: Transaction,
  lobbyId: number,
  teamId: number,
  operation: 'add' | 'remove',
  editionId: number,
): Promise<void> {
  // Locked: two teams joining at once must not overwrite each other or share the last spot.
  const [lobby] = await tx.select().from(lobbies)
    .where(and(eq(lobbies.id, lobbyId), eq(lobbies.edition_id, editionId))).limit(1).for('update');
  if (!lobby) throw DomainError.notFound('Linked lobby not found');
  const settings = asObject(lobby.settings);
  const teamIds = lobbyTeamIds(settings);
  const next = operation === 'add'
    ? [...new Set([...teamIds, teamId])]
    : teamIds.filter((id) => id !== teamId);
  if (operation === 'add') {
    const max = typeof settings.max_teams === 'number' ? settings.max_teams : null;
    if (max != null && max > 0 && next.length > max) {
      throw DomainError.conflict('Lobby is full');
    }
  }
  await updateLobbyRow(tx, lobbyId, { settings: { ...settings, team_ids: next } });
}

/** One change of lobby at a time per team, so it cannot end up holding two places. */
function lockTeamLobbies(tx: Pick<Database, 'execute'>, teamId: number) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtext('qualifier-team'), ${teamId}::int)`);
}

export async function joinQualifierLobbyMembership(
  db: DbPair,
  input: { edition_id: number; lobby_id: number; team_id: number },
): Promise<LobbyRow> {
  return db.dbWrite.transaction(async (tx) => {
    await lockTeamLobbies(tx, input.team_id);
    await loadJoinableLobby(tx, input.edition_id, input.lobby_id);
    const existing = await findQualifierLobbyContainingTeam(tx, input.edition_id, input.team_id);
    if (existing && existing.id !== input.lobby_id) {
      throw DomainError.conflict('Team is already in another qualifier lobby; use switch instead');
    }
    const [lobby] = await tx.select().from(lobbies).where(eq(lobbies.id, input.lobby_id)).limit(1);
    const settings = asObject(lobby?.settings);
    if (lobbyTeamIds(settings).includes(input.team_id)) return lobby!;
    await updateLobbyTeams(tx, input.lobby_id, input.team_id, 'add', input.edition_id);
    const [updated] = await tx.select().from(lobbies).where(eq(lobbies.id, input.lobby_id)).limit(1);
    if (!updated) throw DomainError.notFound('Lobby not found');
    return updated;
  });
}

export async function switchQualifierLobbyMembership(
  db: DbPair,
  /** `from_lobby_id` is accepted from older clients and ignored. */
  input: { edition_id: number; lobby_id: number; team_id: number; from_lobby_id?: number | null },
): Promise<LobbyRow> {
  return db.dbWrite.transaction((tx) => moveTeamToQualifierLobby(tx, input));
}

/** The switch itself, for callers that already hold a transaction. */
export async function moveTeamToQualifierLobby(
  tx: Transaction,
  input: { edition_id: number; lobby_id: number; team_id: number },
): Promise<LobbyRow> {
  await lockTeamLobbies(tx, input.team_id);
  await loadJoinableLobby(tx, input.edition_id, input.lobby_id);
  // Where the team really is, whatever the client says it leaves.
  const existing = await findQualifierLobbyContainingTeam(tx, input.edition_id, input.team_id);
  const fromId = existing?.id ?? null;
  if (fromId === input.lobby_id) {
    const [same] = await tx.select().from(lobbies).where(eq(lobbies.id, input.lobby_id)).limit(1);
    if (!same) throw DomainError.notFound('Lobby not found');
    return same;
  }
  if (fromId != null) {
    // Only an open qualifier lobby can be left: not a bracket match, nor one already played.
    await loadJoinableLobby(tx, input.edition_id, fromId);
    await updateLobbyTeams(tx, fromId, input.team_id, 'remove', input.edition_id);
  }
  await updateLobbyTeams(tx, input.lobby_id, input.team_id, 'add', input.edition_id);
  const [updated] = await tx.select().from(lobbies).where(eq(lobbies.id, input.lobby_id)).limit(1);
  if (!updated) throw DomainError.notFound('Lobby not found');
  return updated;
}