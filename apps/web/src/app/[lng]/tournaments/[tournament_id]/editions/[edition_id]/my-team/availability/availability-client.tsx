"use client"

import "@osutourney/i18n/dashboard"
import { Button, EmptyState, LoadingState, PageHeader, Stack, Toolbar } from "@osutourney/ui"
import Link from "next/link"
import { AvailabilitySchedulePanel } from "@/features/sheets/availability-schedule-panel"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

export function EditionMyTeamAvailabilityClient({
  lng,
  tournamentId,
  editionId,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const { user, loading, login } = useAuth()
  const myTeamBase = `/${lng}/tournaments/${tournamentId}/editions/${editionId}/my-team`
  const editionName =
    initialEdition && typeof initialEdition.name === "string" ? initialEdition.name : ""
  const isLivePace = readStoredEditionSettings(initialEdition?.settings).structure?.pace === "live"

  if (loading) return <LoadingState>{t("common.loading")}</LoadingState>

  if (isLivePace) {
    return (
      <EmptyState
        title={t("edition.moduleDisabledTitle")}
        description={t("edition.myTeamLivePaceHint")}
      />
    )
  }

  if (!user) {
    return (
      <Stack spacing="loose">
        <PageHeader title={t("nav.availability")} description={t("edition.myTeamAvailabilityDescription")} />
        <EmptyState title={t("edition.myTeamSignIn")} description={t("edition.myTeamSignInHint")}>
          <Button onClick={() => login(`${window.location.origin}${myTeamBase}/availability`)}>
            {t("auth.login")}
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("nav.availability")}
        description={
          editionName
            ? `${t("edition.myTeamAvailabilityDescription")} · ${editionName}`
            : t("edition.myTeamAvailabilityDescription")
        }
        actions={
          <Toolbar>
            <Button size="sm" variant="outline" render={<Link href={myTeamBase} />}>
              {t("edition.myTeamOverview")}
            </Button>
          </Toolbar>
        }
      />
      <AvailabilitySchedulePanel editionId={editionId} />
    </Stack>
  )
}