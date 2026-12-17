"use client"

import { RefereeMatchSheet } from "@/components/referee-match-sheet"

/** @deprecated Prefer `RefereeMatchSheet` — kept as a thin lobby alias. */
export function LobbyRefereeHelpers({
  lobby,
  lobbyId,
  matchId,
  editionId,
}: {
  lobby: Record<string, unknown>
  lobbyId: string
  matchId: string
  editionId: string
}) {
  return (
    <RefereeMatchSheet
      lobby={lobby}
      lobbyId={lobbyId}
      matchId={matchId}
      editionId={editionId}
    />
  )
}
