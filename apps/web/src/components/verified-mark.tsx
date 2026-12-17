"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./verified-mark.css"

export function VerifiedMark({ show }: { show?: boolean }) {
  const { t } = useSiteI18n()
  if (!show) return null
  return <span className="verified-mark">{t("verified.badge")}</span>
}