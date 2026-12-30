import { useEffect, useState } from "react"
import {
  INITIAL_IRC_STATE,
  ircBridge,
  isTauriRuntime,
  reduceIrcLine,
  type IrcStoreState,
} from "../../lib/irc-bridge"

/** IRC lines and connection status of the local bridge, plus sending and joining. */
export function useIrcState() {
  const [ircState, setIrcState] = useState<IrcStoreState>(INITIAL_IRC_STATE)

  useEffect(() => {
    if (!isTauriRuntime()) return
    let unlistenLine: (() => void) | undefined
    let unlistenStatus: (() => void) | undefined

    void ircBridge
      .onLine((ev) => {
        setIrcState((prev) => reduceIrcLine(prev, ev))
      })
      .then((fn) => {
        unlistenLine = fn
      })

    void ircBridge
      .onStatus((status) => {
        setIrcState((prev) => ({
          ...prev,
          connected: status.connected,
          username: status.username,
          error: status.error,
        }))
      })
      .then((fn) => {
        unlistenStatus = fn
      })

    return () => {
      unlistenLine?.()
      unlistenStatus?.()
    }
  }, [])

  async function handleJoinChannel(channel: string) {
    if (isTauriRuntime() && ircState.connected) {
      await ircBridge.join(channel).catch((error: unknown) => {
        console.warn("Referee could not join the channel:", error)
      })
    }
  }

  async function handleSendCommand(channel: string, message: string) {
    if (isTauriRuntime() && ircState.connected) {
      await ircBridge.send(channel, message)
    }
    setIrcState((prev) =>
      reduceIrcLine(prev, {
        raw: `PRIVMSG ${channel} :${message}`,
        prefix: prev.username ?? "me",
        command: "PRIVMSG",
        channel,
        sender: prev.username ?? "me",
        text: message,
      }),
    )
  }

  return { ircState, handleJoinChannel, handleSendCommand }
}
