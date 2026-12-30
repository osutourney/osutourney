"use client"

import { PageHeader, Stack } from "@osutourney/ui"
import { useParams } from "next/navigation"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { LicenseConsole } from "@/features/license/license-console"

export default function TournamentLicensePage() {
  const { lng, tournament_id } = useParams<{ lng: string; tournament_id: string }>()
  const { t } = useSiteI18n(lng)

  return (
    <Stack spacing="loose" className="dash-page">
      <PageHeader title={t("license.title")} description={t("license.description")} />
      <LicenseConsole tournamentId={tournament_id} lng={lng} />
    </Stack>
  )
}
