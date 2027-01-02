"use client"

import { UiLabelsProvider, type UiLabels } from "@osutourney/ui"
import { useMemo, type ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Texts the UI kit writes itself ("Reset", "Close", "No results"…) in the page language. */
export function KitLabels({ lng, children }: { lng: string; children: ReactNode }) {
  const { t } = useSiteI18n(lng)
  const labels = useMemo<UiLabels>(
    () => ({
      all: t("common.all"),
      calendar: t("common.calendar"),
      close: t("common.close"),
      loading: t("common.loading"),
      move: t("common.moveWindow"),
      noResults: t("common.noResults"),
      open: t("common.open"),
      reset: t("common.reset"),
      resize: t("common.resizeWindow"),
      showPassword: t("common.showPassword"),
      sidebar: t("common.sidebar"),
      toggleSidebar: t("common.toggleSidebar"),
    }),
    [t],
  )
  return <UiLabelsProvider labels={labels}>{children}</UiLabelsProvider>
}
