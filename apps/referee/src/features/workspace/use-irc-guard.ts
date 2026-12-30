import { useState } from "react"

/** Commands need a connected IRC session; without one, ask to set it up. */
export function useIrcGuard(
  connected: boolean,
  onSendCommand: (channel: string, command: string) => Promise<void>,
) {
  const [ircNeededOpen, setIrcNeededOpen] = useState(false)

  function requireIrc(): boolean {
    if (connected) return true
    setIrcNeededOpen(true)
    return false
  }

  async function sendCommand(channel: string, command: string) {
    if (!requireIrc()) return
    await onSendCommand(channel, command)
  }

  return { ircNeededOpen, setIrcNeededOpen, requireIrc, sendCommand }
}
