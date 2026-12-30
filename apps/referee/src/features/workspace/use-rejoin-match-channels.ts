import { useEffect, useRef } from "react"
import { ircBridge, isTauriRuntime } from "../../lib/irc-bridge"
import type { OpenMatchTab } from "../../lib/match-tabs"

/** A new connection starts outside every channel, also after losing the previous one. */
export function useRejoinMatchChannels(openTabs: OpenMatchTab[], connected: boolean) {
  const openTabsRef = useRef(openTabs)
  useEffect(() => {
    openTabsRef.current = openTabs
  }, [openTabs])
  useEffect(() => {
    if (!connected || !isTauriRuntime()) return
    for (const tab of openTabsRef.current) {
      if (!tab.ircChannel) continue
      ircBridge.join(tab.ircChannel).catch((error: unknown) => {
        console.warn("Referee could not join the channel of a match:", error)
      })
    }
  }, [connected])
}
