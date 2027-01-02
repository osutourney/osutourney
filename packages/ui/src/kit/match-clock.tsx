"use client"

import { IconHourglass, IconHourglassOff, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"
import { useEffect, useState } from "react"
import { Button } from "../components/button"
import { NumberStepper } from "../components/number-stepper"
import { Text } from "./text"

export type MatchClockLabels = {
  choose: string
  startCountdown: string
  cancelCountdown: string
  start: string
  startMap: string
  cancelStart: string
  seconds: string
  /** "42 s left". */
  remaining: (seconds: number) => string
}

const positive = (value: string, fallback: number) => Math.max(1, Number(value) || fallback)

/** The two countdowns of a lobby: the time to choose (`!mp timer`) and the start of the map. */
export function MatchClock({
  labels,
  chooseSeconds,
  running,
  disabled,
  onTimer,
  onStart,
  onCancel,
}: {
  labels: MatchClockLabels
  /** Default of the current step. */
  chooseSeconds: number
  /** Countdown this app knows is running. */
  running?: { kind: "choose" | "start"; seconds: number } | null
  disabled?: boolean
  onTimer: (seconds: number) => void | Promise<unknown>
  onStart: (seconds: number) => void | Promise<unknown>
  onCancel: () => void | Promise<unknown>
}) {
  const [choose, setChoose] = useState(String(chooseSeconds))
  const [start, setStart] = useState("10")
  useEffect(() => setChoose(String(chooseSeconds)), [chooseSeconds])

  const rows = [
    {
      kind: "choose" as const,
      label: labels.choose,
      value: choose,
      onChange: setChoose,
      run: () => onTimer(positive(choose, chooseSeconds)),
      action: labels.startCountdown,
      cancel: labels.cancelCountdown,
      icons: [IconHourglass, IconHourglassOff] as const,
    },
    {
      kind: "start" as const,
      label: labels.start,
      value: start,
      onChange: setStart,
      run: () => onStart(positive(start, 10)),
      action: labels.startMap,
      cancel: labels.cancelStart,
      icons: [IconPlayerPlay, IconPlayerStop] as const,
    },
  ]

  return (
    <div className="match-clock">
      {rows.map((row) => {
        const [Run, Cancel] = row.icons
        return (
          <div key={row.kind} className="match-clock__row" role="group" aria-label={row.label}>
            <span className="match-clock__label">{row.label}</span>
            <NumberStepper min={1} value={row.value} onChange={row.onChange} unit={labels.seconds} aria-label={row.label} />
            <Button size="sm" variant="secondary" disabled={disabled} onClick={row.run}>
              <Run size={14} aria-hidden />
              <span>{row.action}</span>
            </Button>
            <Button size="sm" variant="ghost" disabled={disabled} onClick={onCancel}>
              <Cancel size={14} aria-hidden />
              <span>{row.cancel}</span>
            </Button>
            {running?.kind === row.kind ? (
              <Text className="match-clock__remaining" role="timer">{labels.remaining(running.seconds)}</Text>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
