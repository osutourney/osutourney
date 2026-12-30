"use client"

import { PageHeader, Stack } from "@osutourney/ui"
import { useParams } from "next/navigation"
import { GuildBillingPanel } from "@/features/billing/guild-billing-panel"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useTournamentGuildId } from "@/hooks/use-tournament-guild"

export default function TournamentBillingPage() {
  const { lng, tournament_id } = useParams<{ lng: string; tournament_id: string }>()
  const { t } = useSiteI18n(lng)
  const guildId = useTournamentGuildId(tournament_id)

  return (
    <Stack spacing="loose" className="dash-page">
      <PageHeader
        title={t("dashboard:nav.donations")}
        description={t("dashboard:guild.paymentsDescription")}
      />
      {guildId ? <GuildBillingPanel guildId={guildId} lng={lng} /> : null}
    </Stack>
  )
}
