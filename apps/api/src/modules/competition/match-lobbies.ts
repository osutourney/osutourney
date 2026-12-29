import { lobbyStaffIds } from '@osutourney/contracts/node-draft';

type Row = Record<string, unknown>;
const ROLES = ['referee', 'streamer', 'caster'] as const;

/** A match points at its lobby; the lobby row does not know its match. */
export function matchLobbyId(match: Row): string {
  return String(match.lobby_id ?? match.lobbyId ?? '');
}

/** Lobbies of the given matches. */
export function lobbiesOfMatches(lobbies: Row[], matches: Row[], matchIds: string[]): Row[] {
  const lobbyIds = new Set(
    matches.filter((match) => matchIds.includes(String(match.id))).map(matchLobbyId).filter(Boolean),
  );
  return lobbies.filter((lobby) => lobbyIds.has(String(lobby.id)));
}

/** Matches whose lobby has the user as referee, streamer or caster. */
export function matchesStaffedBy(matches: Row[], lobbies: Row[], userId: string): Row[] {
  const lobbyIds = new Set(
    lobbies
      .filter((lobby) => ROLES.some((role) => lobbyStaffIds(lobby, role).includes(userId)))
      .map((lobby) => String(lobby.id)),
  );
  return matches.filter((match) => lobbyIds.has(matchLobbyId(match)));
}
