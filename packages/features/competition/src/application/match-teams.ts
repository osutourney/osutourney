import type { AuditWriter } from '@osutourney/audit';
import type { SetMatchTeamsDto } from '@osutourney/contracts/competition';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';
import { DomainError } from '@osutourney/domain-kit';
import type { BracketRepository, CompetitionRepository } from '../domain/index.js';

const DECIDED = ['completed', 'finished', 'forfeit'];

/**
 * Staff change of who plays a match. A bracket match takes its teams from its node, so the node
 * changes too; the lobby keeps a copy that the Autoreferee reads.
 */
export async function setMatchTeams(
  repo: CompetitionRepository,
  brackets: BracketRepository,
  audit: AuditWriter,
  matchId: number,
  input: SetMatchTeamsDto,
  editionTeamIds: (editionId: number) => Promise<number[]>,
  actor?: string,
) {
  const match = await repo.getMatch(matchId);
  if (!match) throw DomainError.notFound('Match not found');
  if (match.winner_team_id != null || DECIDED.includes(String(match.status))) {
    throw DomainError.conflict('This match was already decided: revert it first');
  }
  const { home_team_id: home, away_team_id: away } = input;
  if (home != null && home === away) throw DomainError.invalid('A team cannot play against itself');
  const known = new Set(await editionTeamIds(Number(match.edition_id)));
  if ([home, away].some((id) => id != null && !known.has(id))) {
    throw DomainError.invalid('The team does not play in this edition');
  }

  const lobbyId = typeof match.lobby_id === 'number' ? match.lobby_id : undefined;
  const lobby = lobbyId ? await repo.getLobby(lobbyId) : undefined;
  const settings = readLobbySettings(lobby?.settings);
  if (settings.autorefereeEnabled && lobby?.externalId) {
    throw DomainError.conflict('Turn the Autoreferee off before changing the teams');
  }

  const nodeId = Number(match.bracket_node_id ?? settings.bracket_node_id ?? 0);
  if (nodeId > 0) await brackets.updateNodeState(nodeId, { home_team_id: home, away_team_id: away });
  if (lobbyId) {
    await repo.patchLobbySettings(lobbyId, {
      home_team_id: home, away_team_id: away, red_team_id: null, blue_team_id: null,
    });
  }
  const updated = await repo.patchMatch(matchId, { home_team_id: home, away_team_id: away });
  await audit({
    actor_id: actor,
    action: 'match.set-teams',
    entityType: 'match',
    entityId: String(matchId),
    before: { home_team_id: match.home_team_id, away_team_id: match.away_team_id },
    after: { home_team_id: home, away_team_id: away },
    metadata: { edition_id: match.edition_id },
  });
  return updated;
}
