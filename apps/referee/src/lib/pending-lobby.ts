import type { CreatedMpAck } from "./irc-bridge"

type PendingCreate = { roomName: string; since: string }

/**
 * Matches waiting for the room of their `!mp make`. Kept outside the workspace: BanchoBot may answer
 * while another match is open, and its room must not end up in that one.
 */
const pending = new Map<string, PendingCreate>()

export function expectCreatedLobby(lobbyId: string, roomName: string, since = new Date().toISOString()) {
  pending.set(lobbyId, { roomName, since })
}

export function forgetCreatedLobby(lobbyId: string) {
  pending.delete(lobbyId)
}

/** True once, for the match that asked for this room: by its name, or because no other match is waiting. */
export function claimCreatedLobby(lobbyId: string, created: CreatedMpAck): boolean {
  const own = pending.get(lobbyId)
  if (!own || created.receivedAt < own.since) return false
  if (pending.size > 1 && created.roomName.trim() !== own.roomName.trim()) return false
  pending.delete(lobbyId)
  return true
}
