import type { CompetitionSources } from './sources.js';
import { eq, sql } from 'drizzle-orm';
import type { Database } from '@osutourney/database';
import { bracketNodes, lobbies, matches, rounds } from '@osutourney/database/competition';
import { asLobbySettings } from '../domain/index.js';
import { lobbyNeedsTeams, nodeLobbyName } from '../domain/node-lobbies.js';

const idOf = (value: unknown): number | null => (typeof value === 'number' && value > 0 ? value : null);

/**
 * Copies the teams of a node to its lobbies and matches. They are created before the teams are
 * known, and everything that plays the match (Autoreferee, forfeits, schedule) reads them there.
 */
export async function syncNodeTeams(db: Database, nodeId: number, sources: CompetitionSources): Promise<void> {
  const [node] = await db.select({ state: bracketNodes.state, round: rounds.name }).from(bracketNodes)
    .leftJoin(rounds, eq(rounds.id, bracketNodes.round_id))
    .where(eq(bracketNodes.id, nodeId)).limit(1);
  if (!node) return;
  const state = asLobbySettings(node.state);
  const home = idOf(state.home_team_id);
  const away = idOf(state.away_team_id);
  const rows = await db.select().from(lobbies)
    .where(eq(lobbies.bracket_node_id, Number(nodeId)));
  const stale = rows.filter((lobby) => lobbyNeedsTeams(lobby.status, lobby.settings, state));
  if (stale.length === 0) return;

  const nameOf = async (id: number | null) => {
    if (id == null) return 'TBD';
    const team = await sources.team(db, id);
    return team?.name ?? `#${id}`;
  };
  const names = { home: await nameOf(home), away: await nameOf(away) };
  const round = node.round ?? 'Bracket';
  for (const lobby of stale) {
    const settings: Record<string, unknown> = { ...asLobbySettings(lobby.settings), home_team_id: home, away_team_id: away };
    // Colors of teams that no longer play here.
    if ([settings.red_team_id, settings.blue_team_id].some((id) => id != null && id !== home && id !== away)) {
      delete settings.red_team_id;
      delete settings.blue_team_id;
    }
    // A name written by staff stays.
    const automatic = settings.auto_generated === true && lobby.name?.startsWith(`${round} · `);
    await db.update(lobbies).set({
      settings,
      ...(automatic ? { name: nodeLobbyName({ round, ...names, side: settings.playing_side }) } : {}),
    }).where(eq(lobbies.id, lobby.id));
    await db.update(matches).set({ home_team_id: home, away_team_id: away }).where(eq(matches.lobby_id, lobby.id));
  }
}
