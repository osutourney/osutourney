"use client"

import { Button, HexColorField, Input, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMemo } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  DEFAULT_SCORE_COLOR_STOPS,
  gradientCss,
  normalizeScoreStops,
  WIN_CONDITIONS,
  type ScoreColorStop,
  type ScoreColorStopsByMetric,
  type WinCondition,
} from "@/lib/score-visuals"

const METRIC_LABEL: Record<WinCondition, string> = {
  score: "Score",
  score_v2: "ScoreV2",
  accuracy: "Accuracy",
  combo: "Combo",
}

/** Accuracy stops are stored as 0..1 fractions but edited as percentages. */
const displayValue = (key: WinCondition, value: number) =>
  key === "accuracy" ? Math.round(value * 10000) / 100 : value
const storedValue = (key: WinCondition, value: number) => (key === "accuracy" ? value / 100 : value)

/**
 * Score colors per win condition (ScoreV2 / Accuracy / Combo): a gradient bar and a fixed set of
 * stops. Stops can be recolored and moved, but not added or removed.
 */
export function ScoreColorStopsEditor({
  value,
  onChange,
  disabled,
  showHint = true,
}: {
  value: ScoreColorStopsByMetric
  onChange: (next: ScoreColorStopsByMetric) => void
  disabled?: boolean
  /** Inline explanation; off when the surrounding section already has it in its "?". */
  showHint?: boolean
}) {
  const { t } = useSiteI18n()
  const resolved = useMemo(() => {
    const normalized = normalizeScoreStops(value)
    const out = {} as Record<WinCondition, ScoreColorStop[]>
    for (const key of WIN_CONDITIONS) out[key] = normalized[key] ?? DEFAULT_SCORE_COLOR_STOPS[key]
    return out
  }, [value])

  function patch(key: WinCondition, stops: ScoreColorStop[]) {
    onChange({ ...value, [key]: stops })
  }

  return (
    <Stack spacing="loose">
      {showHint ? <Text muted>{t("dashboard:settings.scoreColorsHint")}</Text> : null}
      {WIN_CONDITIONS.map((key) => {
        const stops = resolved[key]
        return (
          <Stack key={key} spacing="tight">
            <Text style={{ fontWeight: 600 }}>{METRIC_LABEL[key]}</Text>
            <div className="settings-gradient" style={{ background: gradientCss(stops) }} />
            <div className="settings-stops">
              {stops.map((stop, index) => (
                <div key={`${key}-${index}`} className="settings-stops__item">
                  <HexColorField
                    value={stop.color}
                    disabled={disabled}
                    aria-label={t("dashboard:settings.stopColor", { metric: METRIC_LABEL[key], n: index + 1 })}
                    onChange={(color) =>
                      patch(key, stops.map((row, i) => (i === index ? { ...row, color } : row)))
                    }
                  />
                  <Input
                    type="number"
                    step="any"
                    className="settings-gradient__value"
                    value={displayValue(key, stop.value)}
                    disabled={disabled}
                    aria-label={t("dashboard:settings.stopValue", { metric: METRIC_LABEL[key], n: index + 1 })}
                    onChange={(event) =>
                      patch(
                        key,
                        stops.map((row, i) =>
                          i === index ? { ...row, value: storedValue(key, Number(event.target.value) || 0) } : row,
                        ),
                      )
                    }
                  />
                </div>
              ))}
            </div>
            {!disabled && value[key] ? (
              <Toolbar>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const next = { ...value }
                    delete next[key]
                    onChange(next)
                  }}
                >
                  {t("dashboard:settings.restoreDefault")}
                </Button>
              </Toolbar>
            ) : null}
          </Stack>
        )
      })}
    </Stack>
  )
}
