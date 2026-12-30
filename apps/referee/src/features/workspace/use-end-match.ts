import { mpCommands } from "@osutourney/contracts/referee-helpers"
import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import type { RefereeRemoteClient } from "../../lib/remote-api"

type EndMatchInput = {
  lobbyId: string
  matchId: string | number | null | undefined
  ircChannel: string | null
  remote: RefereeRemoteClient
  requireIrc: () => boolean
  onSendCommand: (channel: string, command: string) => Promise<void>
}

export function useEndMatch({
  lobbyId,
  matchId,
  ircChannel,
  remote,
  requireIrc,
  onSendCommand,
}: EndMatchInput) {
  const qc = useQueryClient()
  const [endMatchOpen, setEndMatchOpen] = useState(false)
  const [endMatchBusy, setEndMatchBusy] = useState(false)

  async function handleEndMatch() {
    setEndMatchBusy(true)
    try {
      if (ircChannel) {
        if (!requireIrc()) return
        await onSendCommand(ircChannel, mpCommands.close())
      }
      await remote.closeLobby(lobbyId, true)
      void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
      if (matchId != null) {
        void qc.invalidateQueries({ queryKey: ["ref-match", lobbyId] })
      }
      setEndMatchOpen(false)
    } finally {
      setEndMatchBusy(false)
    }
  }

  return { endMatchOpen, setEndMatchOpen, endMatchBusy, handleEndMatch }
}
