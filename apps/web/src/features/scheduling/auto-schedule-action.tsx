"use client"

import { Button } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function AutoScheduleAction({ pending, onRun }: { pending: boolean; onRun: () => void }) {
  const { t } = useSiteI18n()
  return (
    <Button variant="outline" loading={pending} onClick={onRun}>
      {t("dashboard:competitionFlow.autoSchedule")}
    </Button>
  )
}
