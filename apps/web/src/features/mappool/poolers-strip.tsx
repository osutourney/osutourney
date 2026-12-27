"use client"

import { Text } from "@osutourney/ui"
import { EntityThumb } from "@/components/entity-thumb"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import type { Pooler } from "./poolers"
import "./poolers-strip.css"

/** Who curates the mappools of an edition. Renders nothing when no one holds the role. */
export function PoolersStrip({ poolers, lng }: { poolers: Pooler[]; lng?: string }) {
  const { t } = useSiteI18n(lng)
  if (poolers.length === 0) return null

  return (
    <section className="poolers-strip" aria-label={t("dashboard:mappools.poolers")}>
      <Text muted className="poolers-strip__title">
        {t("dashboard:mappools.poolers")}
      </Text>
      <ul className="poolers-strip__list">
        {poolers.map((pooler) => (
          <li key={pooler.id} className="poolers-strip__item">
            <EntityThumb kind="avatar" src={pooler.avatar} name={pooler.name} />
            <span className="poolers-strip__name">{pooler.name}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
