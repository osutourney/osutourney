"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import type { FeatureLevel } from "@/lib/feature-level"
import "./level-tag.css"

/** "Required / Optional / Advanced" chip; hovering it says what that means for the host. */
export function LevelTag({ level }: { level: FeatureLevel }) {
  const { t } = useSiteI18n()
  return (
    <span className="level-tag" data-level={level} title={t(`dashboard:level.${level}Hint`)}>
      {t(`dashboard:level.${level}`)}
    </span>
  )
}
