import { parseUserId } from '@osutourney/contracts/ids';
import type { MyTeamsReader } from '../domain/my-teams.js';

/** Competition teams the user plays on, with enough edition context to render a card. */
export async function listMyTeamCards(reader: MyTeamsReader, userId: string) {
  const uid = parseUserId(userId);
  if (!uid) return [];
  const rows = await reader.teamsOfUser(uid);

  return rows.map(({ team, edition, tournament }) => ({
    id: team.id,
    team_id: team.id,
    name: team.name,
    logo_url: team.logoUrl,
    tournament_id: tournament.id,
    tournament_name: tournament.name,
    edition_id: edition.id,
    edition_name: edition.name,
    status: edition.status,
    gamemode: edition.gamemode,
    team_size: edition.teamSize,
    min_rank: edition.minRank,
    max_rank: edition.maxRank,
    is_captain: team.captain_id === uid,
  }));
}
