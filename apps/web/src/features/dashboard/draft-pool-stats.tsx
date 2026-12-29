"use client"

import { EmptyState, LoadingState, SlotChip, Text } from "@osutourney/ui"
import { useMemo } from "react"
import type { DraftSlotStats } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./draft-pool-stats.css"

const MOD_ORDER = ["NM", "HD", "HR", "DT", "FM", "TB", "EZ", "HT", "FL", "OTHER"] as const

function modFamily(slot: string): string {
  const match = slot.trim().toUpperCase().match(/^([A-Z]+)/)
  const code = match?.[1] ?? "OTHER"
  return (MOD_ORDER as readonly string[]).includes(code) ? code : "OTHER"
}

function formatRate(count: number, rate: number) {
  return `${count} (${rate}%)`
}

type Kind = "protect" | "ban" | "pick"

/** Spodai pool-stats parity: protect / ban / pick rates per mappool slot, grouped by mod. */
export function DraftPoolStats({
  slots,
  drafts,
  slotColors,
  loading,
  error,
}: {
  slots: DraftSlotStats[]
  drafts: number
  slotColors?: Record<string, string> | null
  loading?: boolean
  error?: string | null
}) {
  const { t } = useSiteI18n()
  const groups = useMemo(() => {
    const map = new Map<string, DraftSlotStats[]>()
    for (const slot of slots) {
      const family = modFamily(slot.slot)
      map.set(family, [...(map.get(family) ?? []), slot])
    }
    return MOD_ORDER.flatMap((family) => {
      const rows = map.get(family)
      if (!rows?.length) return []
      return [{ family, rows }]
    })
  }, [slots])

  if (loading) return <LoadingState />
  if (error) return <Text muted>{error}</Text>
  if (slots.length === 0) {
    return (
      <EmptyState
        title={t("dashboard:stats.draftEmpty")}
        description={t("dashboard:stats.draftEmptyHint")}
      />
    )
  }

  const bar = (kind: Kind, count: number, rate: number, label: string) => (
    <div className="draft-pool-stats__bar-row" key={kind}>
      <span className="draft-pool-stats__bar-label">{label}</span>
      <div
        className="draft-pool-stats__track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rate}
        aria-label={`${label} ${rate}%`}
      >
        <div
          className={`draft-pool-stats__fill draft-pool-stats__fill--${kind}`}
          style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
        />
      </div>
      <span className="draft-pool-stats__bar-value">{formatRate(count, rate)}</span>
    </div>
  )

  return (
    <div className="draft-pool-stats">
      <div className="draft-pool-stats__meta">
        <Text muted>{t("dashboard:stats.draftHint", { count: drafts })}</Text>
      </div>
      <div className="draft-pool-stats__legend" aria-hidden>
        <span className="draft-pool-stats__swatch draft-pool-stats__swatch--protect">
          {t("dashboard:stats.draftProtects")}
        </span>
        <span className="draft-pool-stats__swatch draft-pool-stats__swatch--ban">
          {t("dashboard:stats.draftBans")}
        </span>
        <span className="draft-pool-stats__swatch draft-pool-stats__swatch--pick">
          {t("dashboard:stats.draftPicks")}
        </span>
      </div>

      {groups.map((group) => (
        <section key={group.family} className="draft-pool-stats__group">
          <h3 className="draft-pool-stats__group-title">
            <SlotChip slot={group.family} colors={slotColors} />
          </h3>
          {group.rows.map((row) => (
            <div key={row.slot} className="draft-pool-stats__row">
              <div className="draft-pool-stats__slot">
                <SlotChip slot={row.slot} colors={slotColors} size="xs" />
              </div>
              <div className="draft-pool-stats__bars">
                {bar("protect", row.protects, row.protect_rate, t("dashboard:stats.draftProtects"))}
                {bar("ban", row.bans, row.ban_rate, t("dashboard:stats.draftBans"))}
                {bar("pick", row.picks, row.pick_rate, t("dashboard:stats.draftPicks"))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
