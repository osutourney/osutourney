"use client"

import "@osutourney/i18n/dashboard"
import { Button, EmptyState, LoadingState, PageHeader, Stack, Toolbar } from "@osutourney/ui"
import Link from "next/link"
import { AvailabilitySchedulePanel } from "@/features/sheets/availability-schedule-panel"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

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
  const settings =
    initialEdition?.settings &&
    typeof initialEdition.settings === "object" &&
    !Array.isArray(initialEdition.settings)
      ? (initialEdition.settings as Record<string, unknown>)
      : {}
  const structure =
    settings.structure &&
    typeof settings.structure === "object" &&
    !Array.isArray(settings.structure)
      ? (settings.structure as Record<string, unknown>)
      : {}
  const isLivePace = structure.pace === "live"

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