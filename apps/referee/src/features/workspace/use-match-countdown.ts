import { countdownFrom } from "@osutourney/rules/referee-helpers"
import { useEffect, useState } from "react"

type Running = { kind: "choose" | "start"; seconds: number }

/** The countdown this app started in the lobby, followed from the commands it sends. */
export function useMatchCountdown() {
  const [deadline, setDeadline] = useState<{ kind: Running["kind"]; at: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!deadline) return
    const id = setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= deadline.at) setDeadline(null)
    }, 500)
    return () => clearInterval(id)
  }, [deadline])

  function track(command: string) {
    const next = countdownFrom(command)
    if (next === undefined) return
    setNow(Date.now())
    setDeadline(next ? { kind: next.kind, at: Date.now() + next.seconds * 1000 } : null)
  }

  const running: Running | null = deadline
    ? { kind: deadline.kind, seconds: Math.max(0, Math.ceil((deadline.at - now) / 1000)) }
    : null
  return { running, track }
}
