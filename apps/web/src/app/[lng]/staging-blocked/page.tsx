"use client"

import "@osutourney/i18n/dashboard"
import { EmptyState, PageHeader, Stack } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export default function StagingBlockedPage() {
  const { t } = useSiteI18n()
  return (
    <Stack spacing="loose">
      <PageHeader title={t("dashboard:staging.accessBlocked")} />
      <EmptyState
        title={t("dashboard:staging.blockedTitle")}
        description={t("dashboard:staging.blockedBody")}
      />
    </Stack>
  )
}
