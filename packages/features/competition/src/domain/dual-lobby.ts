import { readLobbySettings } from '@osutourney/contracts/lobby-settings';
/** Nest-style dual-lobby / async advance gates. */

export type LobbyGateRow = {
  id: number;
  status: string;
  settings?: Record<string, unknown> | null;
};

const CLOSED = new Set(['closed', 'forfeit', 'completed', 'finished']);

export function isLobbyClosedForAdvance(status: string): boolean {
  return CLOSED.has(status);
}

function settingsOf(lobby: LobbyGateRow): Record<string, unknown> {
  return readLobbySettings(lobby.settings);
}

/** Pair key from settings.dualLobbyGroup / paired_lobby_id. */
export function dualLobbyPairId(lobby: LobbyGateRow): string | undefined {
  const settings = settingsOf(lobby);
  if (typeof settings.dualLobbyGroup === 'string' && settings.dualLobbyGroup) return settings.dualLobbyGroup;
  if (typeof settings.paired_lobby_id === 'number' && settings.paired_lobby_id > 0) {
    return [lobby.id, settings.paired_lobby_id].sort((a, b) => a - b).join(':');
  }
  return undefined;
}

function playingSide(lobby: LobbyGateRow): 'home' | 'away' | undefined {
  const settings = settingsOf(lobby);
  const raw = settings.playing_side ?? settings.playingSide;
  if (raw === 'home' || raw === 'away') return raw;
  if (raw === 'blue' || raw === 'red') return raw === 'blue' ? 'home' : 'away';
  return undefined;
}

function isAsyncLobby(lobby: LobbyGateRow): boolean {
  const settings = settingsOf(lobby);
  return settings.mode === 'async' || settings.lobby_mode === 'async';
}

function bracketNodeKey(lobby: LobbyGateRow): string | undefined {
  const settings = settingsOf(lobby);
  return typeof settings.bracket_node_id === 'number' ? String(settings.bracket_node_id) : undefined;
}

/**
 * Blocks advance until every peer in the dual-lobby group (or Nest async
 * home/away pair on the same bracket node) is closed.
 */
export function canAdvanceDualLobbyGroup(lobbies: LobbyGateRow[], lobbyId: number): {
  ok: boolean;
  waitingFor: number[];
  group: string | null;
  waitingForAsync?: boolean;
} {
  const self = lobbies.find((row) => row.id === lobbyId);
  if (!self) return { ok: false, waitingFor: [lobbyId], group: null };

  const group = dualLobbyPairId(self);
  if (group) {
    const peers = lobbies.filter((row) => dualLobbyPairId(row) === group);
    const waitingFor = peers.filter((row) => !isLobbyClosedForAdvance(row.status)).map((row) => row.id);
    return { ok: waitingFor.length === 0, waitingFor, group };
  }

  const nodeId = bracketNodeKey(self);
  if (nodeId && isAsyncLobby(self)) {
    const siblings = lobbies.filter((row) => bracketNodeKey(row) === nodeId);
    const hasHome = siblings.some((row) => playingSide(row) === 'home');
    const hasAway = siblings.some((row) => playingSide(row) === 'away');
    if (!hasHome || !hasAway) {
      return {
        ok: false,
        waitingFor: siblings.filter((row) => !isLobbyClosedForAdvance(row.status)).map((row) => row.id),
        group: `async:${nodeId}`,
        waitingForAsync: true,
      };
    }
    const waitingFor = siblings.filter((row) => !isLobbyClosedForAdvance(row.status)).map((row) => row.id);
    return {
      ok: waitingFor.length === 0,
      waitingFor,
      group: `async:${nodeId}`,
      waitingForAsync: waitingFor.length > 0,
    };
  }

  return {
    ok: isLobbyClosedForAdvance(self.status),
    waitingFor: isLobbyClosedForAdvance(self.status) ? [] : [lobbyId],
    group: null,
  };
}
