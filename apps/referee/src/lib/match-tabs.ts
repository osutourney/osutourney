import type { RemoteLobby, StaffEdition } from "./remote-api"
import { readLobbySettings } from "@osutourney/contracts/lobby-settings"

export type OpenMatchTab = {
  lobby: RemoteLobby
  edition: StaffEdition
  ircChannel: string | null
}

/** Opening a match that already has a tab keeps the existing one. */
export function addMatchTab(tabs: OpenMatchTab[], tab: OpenMatchTab): OpenMatchTab[] {
  if (tabs.some((item) => String(item.lobby.id) === String(tab.lobby.id))) return tabs
  return [...tabs, tab]
}

export function removeMatchTab(tabs: OpenMatchTab[], lobbyId: string): OpenMatchTab[] {
  return tabs.filter((item) => String(item.lobby.id) !== lobbyId)
}

export function bindMpChannel(tabs: OpenMatchTab[], lobbyId: string, mpId: string): OpenMatchTab[] {
  const ircChannel = `#mp_${mpId}`
  return tabs.map((item) =>
    String(item.lobby.id) === lobbyId
      ? {
          ...item,
          ircChannel,
          lobby: { ...item.lobby, externalId: mpId },
        }
      : item,
  )
}

/** The already loaded edition carries the theme; the card payload is the fallback. */
export function pickThemedEdition(
  loaded: StaffEdition | undefined,
  edition: StaffEdition,
): StaffEdition {
  return loaded && String(loaded.id) === String(edition.id) ? loaded : edition
}

function numericValue(value: unknown): number {
  if (typeof value === "number") return value
  return typeof value === "string" && value.trim() ? Number(value) : NaN
}

/** Match number stored in the lobby settings, when there is one. */
export function tabMatchIndex(settings: unknown): number | null {
  const bag = readLobbySettings(settings)
  const raw = bag.match_index ?? bag.matchIndex
  const index = numericValue(raw)
  return Number.isFinite(index) ? index : null
}
