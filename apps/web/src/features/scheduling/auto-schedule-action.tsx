"use client"

import { Button, Stack } from "@osutourney/ui"
import { PremiumBadge, useRequireDonor } from "@/features/billing/donor-feature-gate"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function AutoScheduleAction({ pending, onRun }: { pending: boolean; onRun: () => void }) {
  const { t } = useSiteI18n()
  const requireDonor = useRequireDonor()
  return (
    <Button
      variant="outline"
      loading={pending}
      onClick={() => requireDonor(onRun)}
    >
      <Stack as="span" row spacing="tight" style={{ alignItems: "center" }}>
        <span>{t("dashboard:competitionFlow.autoSchedule")}</span>
        <PremiumBadge />
      </Stack>
    </Button>
  )
}
