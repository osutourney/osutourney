"use client"

import "@osutourney/i18n/dashboard"
import { Button, EmptyState, LoadingState, PageHeader, Stack } from "@osutourney/ui"
import { IconDoorEnter, IconLock, IconLockCheck, IconLogin } from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getStagingMe } from "@/features/site/api"

export default function StagingGatePage() {
  const { t } = useSiteI18n()
  const { user, login, loading } = useAuth()
  const me = useQuery({ queryKey: ["staging-me", user?.id ?? null], queryFn: getStagingMe, enabled: !loading })

  const state = !me.data ? null : !me.data.gateEnabled ? "open" : me.data.allowed ? "allowed" : "blocked"
  const Icon = state === "open" ? IconDoorEnter : state === "allowed" ? IconLockCheck : IconLock

  return (
    <Stack spacing="loose">
      <PageHeader title={t("dashboard:staging.title")} description={t("dashboard:staging.gatePageDescription")} />
      {me.isError ? (
        <EmptyState icon={<IconLock />} title={t("dashboard:staging.noStatus")} />
      ) : !state ? (
        <LoadingState />
      ) : (
        <EmptyState
          icon={<Icon />}
          title={t(`dashboard:staging.${state}Title`)}
          description={t(`dashboard:staging.${state}Body`)}
        >
          {state === "blocked" && !user ? (
            <Button onClick={() => login()}>
              <IconLogin size={16} aria-hidden />
              <span>{t("dashboard:staging.logInOsu")}</span>
            </Button>
          ) : null}
        </EmptyState>
      )}
    </Stack>
  )
}
