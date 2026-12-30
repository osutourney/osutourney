import { useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import type { RefereeRemoteClient } from "../../lib/remote-api"

type LobbyRealtimeInput = {
  remote: RefereeRemoteClient
  accessToken: string | undefined
  lobbyId: string
  matchId: string | number | null | undefined
}

/** Realtime: invalidate lobby/draft when the lobby room emits */
export function useLobbyRealtime({ remote, accessToken, lobbyId, matchId }: LobbyRealtimeInput) {
  const qc = useQueryClient()

  useEffect(() => {
    const numericId = Number(lobbyId)
    if (!Number.isFinite(numericId) || numericId <= 0) return

    const socket = remote.connectRealtime(accessToken || undefined)
    const invalidate = () => {
      void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
      void qc.invalidateQueries({ queryKey: ["ref-lobby-draft", lobbyId] })
      if (matchId != null) {
        void qc.invalidateQueries({ queryKey: ["ref-match", lobbyId] })
        void qc.invalidateQueries({ queryKey: ["ref-match-scores", String(matchId)] })
      }
    }

    let retry: ReturnType<typeof setTimeout> | undefined
    socket.on("connect", () => {
      // Whatever happened while disconnected was not received.
      void remote.subscribeLobbyRoom(socket, numericId).then(invalidate)
    })
    socket.on("disconnect", (reason) => {
      if (reason !== "io server disconnect") return
      // Expired token: reading again renews it, which opens a new connection. Otherwise retry this one.
      invalidate()
      retry = setTimeout(() => socket.connect(), 5_000)
    })
    socket.onAny(() => invalidate())
    socket.connect()

    return () => {
      clearTimeout(retry)
      void remote.unsubscribeLobbyRoom(socket, numericId).catch(() => undefined)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [accessToken, lobbyId, matchId, qc, remote])
}
