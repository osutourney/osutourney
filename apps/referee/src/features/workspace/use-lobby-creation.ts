import { mpCommands } from "@osutourney/contracts/referee-helpers"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import type { IrcStoreState } from "../../lib/irc-bridge"
import {
  claimCreatedLobby,
  expectCreatedLobby,
  forgetCreatedLobby,
} from "../../lib/pending-lobby"
import type { RefereeRemoteClient } from "../../lib/remote-api"

type LobbyCreationInput = {
  lobbyId: string
  irc: IrcStoreState
  remote: RefereeRemoteClient
  banchoLobbyName: string
  requireIrc: () => boolean
  sendSetRules: (channel: string) => Promise<void>
  onBindMpChannel: (lobbyId: string, mpId: string) => void
  onJoinChannel: (channel: string) => Promise<void>
  onSendCommand: (channel: string, command: string) => Promise<void>
}

/** `!mp make` for this match, and binding the room BanchoBot answers with. */
export function useLobbyCreation({
  lobbyId,
  irc,
  remote,
  banchoLobbyName,
  requireIrc,
  sendSetRules,
  onBindMpChannel,
  onJoinChannel,
  onSendCommand,
}: LobbyCreationInput) {
  const qc = useQueryClient()
  const [creatingLobbyId, setCreatingLobbyId] = useState<string | null>(null)
  const creatingLobby = creatingLobbyId === lobbyId

  // Auto-bind newly created MP lobby from BanchoBot ack
  useEffect(() => {
    const created = irc.lastCreatedMp
    if (!created || !claimCreatedLobby(lobbyId, created)) return
    setCreatingLobbyId(null)

    onBindMpChannel(lobbyId, created.mpId)
    void onJoinChannel(created.channel)
    remote.patchLobby(lobbyId, { externalId: created.mpId }).then(
      () => void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] }),
      (error: unknown) => console.warn("Referee could not save the room of the match:", error),
    )
    void sendSetRules(created.channel)
    void onSendCommand(created.channel, mpCommands.settings())
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bind once per Bancho create ack
  }, [irc.lastCreatedMp, lobbyId, onBindMpChannel, onJoinChannel, onSendCommand, qc, remote])

  async function handleCreateLobby() {
    if (!requireIrc()) return
    setCreatingLobbyId(lobbyId)
    expectCreatedLobby(lobbyId, banchoLobbyName)
    try {
      await onSendCommand("BanchoBot", mpCommands.make(banchoLobbyName))
    } catch (error) {
      forgetCreatedLobby(lobbyId)
      setCreatingLobbyId(null)
      console.warn("Referee could not ask for a room:", error)
    }
  }

  return { creatingLobby, handleCreateLobby }
}
