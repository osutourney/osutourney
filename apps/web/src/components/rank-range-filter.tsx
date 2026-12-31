"use client"

import { parseRankFilter, RANK_FILTER_MAX, RANK_FILTER_MIN } from "@osutourney/rules/rank-filter"
import { Slider } from "@osutourney/ui"
import { useEffect, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./rank-range-filter.css"

const STEPS = 600
const DECADES = Math.log10(RANK_FILTER_MAX)

/** Ranks spread over a log scale: the top 10K deserves as much room as the last 900K. */
function rankAt(position: number): number {
  if (position <= 0) return RANK_FILTER_MIN
  const exact = 10 ** ((position / STEPS) * DECADES)
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(exact)) - 1)
  return Math.round(exact / unit) * unit
}

function positionOf(rank: number): number {
  const clamped = Math.min(RANK_FILTER_MAX, Math.max(RANK_FILTER_MIN, rank))
  return Math.round((Math.log10(clamped) / DECADES) * STEPS)
}

/** Two-handle rank range; writes `from-to`, or nothing when it covers every rank. */
export function RankRangeFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { lng, t } = useSiteI18n()
  const span = parseRankFilter(value)
  const from = span ? positionOf(span.from) : 0
  const to = span ? positionOf(span.to) : STEPS
  const [range, setRange] = useState([from, to])
  useEffect(() => setRange([from, to]), [from, to])

  const format = new Intl.NumberFormat(lng, { notation: "compact", maximumFractionDigits: 1 })
  const [low, high] = [rankAt(range[0]!), rankAt(range[1]!)]
  const all = range[0] === 0 && range[1] === STEPS
  const text = all
    ? t("dashboard:list.all")
    : `#${format.format(low)} – #${format.format(high)}${high >= RANK_FILTER_MAX ? "+" : ""}`

  return (
    <div className="list-filters__field rank-range-filter">
      <span className="list-filters__label rank-range-filter__label">
        {t("dashboard:tournament.filters.rank")}
        <output className="rank-range-filter__value">{text}</output>
      </span>
      <div className="rank-range-filter__control">
        <Slider
          min={0}
          max={STEPS}
          value={range}
          thumbLabel={t("dashboard:tournament.filters.rank")}
          onValueChange={(next) => Array.isArray(next) && setRange([...next])}
          onValueCommitted={(next) => {
            if (!Array.isArray(next)) return
            const [a, b] = [next[0]!, next[1]!]
            onChange(a === 0 && b === STEPS ? "" : `${rankAt(a)}-${rankAt(b)}`)
          }}
        />
      </div>
    </div>
  )
}
