"use client"

import "@osutourney/i18n/dashboard"
import { LoadingState, PageHeader, Stack } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { RecordDetail } from "@/components/record-detail"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getStagingMe, getStagingStatus } from "@/features/site/api"

export default function StagingGatePage() {
  const { t } = useSiteI18n()
  const status = useQuery({ queryKey: ["staging-status"], queryFn: getStagingStatus })
  const me = useQuery({ queryKey: ["staging-me"], queryFn: getStagingMe })

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("dashboard:staging.title")}
        description={t("dashboard:staging.gatePageDescription")}
      />
      {status.isLoading || me.isLoading ? <LoadingState /> : null}
      {!status.isLoading ? (
        <RecordDetail
          title={t("dashboard:staging.status")}
          data={status.data}
          empty={t("dashboard:staging.noStatus")}
        />
      ) : null}
      {!me.isLoading ? (
        <RecordDetail
          title={t("dashboard:staging.me")}
          data={me.data}
          empty={t("dashboard:staging.noMe")}
          fields={[
            "id",
            "user_id",
            "userId",
            "displayName",
            "display_name",
            "username",
            "allowed",
            "granted",
            "reason",
          ]}
        />
      ) : null}
    </Stack>
  )
}
