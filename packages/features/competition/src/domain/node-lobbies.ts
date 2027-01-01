import { asLobbySettings } from './index.js';
import { isLobbyClosedForAdvance } from './dual-lobby.js';

const idOf = (value: unknown): number | null => (typeof value === 'number' && value > 0 ? value : null);

/** Name of an automatic lobby. A lobby of an async pair is named after its own team. */
export function nodeLobbyName(input: {
  round: string;
  home: string;
  away: string;
  side?: unknown;
}): string {
  const notHome = input.side === 'away' ? input.away : `${input.home} vs ${input.away}`;
  const label = input.side === 'home' ? input.home : notHome;
  return `${input.round} · ${label}`.slice(0, 96);
}

/** Whether a lobby still has other teams than its node. A lobby that is over keeps the ones that played. */
export function lobbyNeedsTeams(status: string, lobbySettings: unknown, nodeState: unknown): boolean {
  const settings = asLobbySettings(lobbySettings);
  const state = asLobbySettings(nodeState);
  const home = idOf(settings.home_team_id);
  const away = idOf(settings.away_team_id);
  if (home === idOf(state.home_team_id) && away === idOf(state.away_team_id)) return false;
  return !(isLobbyClosedForAdvance(status) && home && away);
}
