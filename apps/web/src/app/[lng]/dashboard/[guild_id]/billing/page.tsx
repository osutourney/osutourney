"use client"

import { PageHeader, Stack } from "@osutourney/ui"
import { useParams } from "next/navigation"
import { GuildBillingPanel } from "@/features/billing/guild-billing-panel"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export default function GuildBillingPage() {
  const { lng, guild_id } = useParams<{ lng: string; guild_id: string }>()
  const { t } = useSiteI18n(lng)

  return (
    <Stack spacing="loose" className="dash-page">
      <PageHeader
        title={t("dashboard:nav.donations")}
        description={t("dashboard:guild.paymentsDescription")}
      />
      <GuildBillingPanel guildId={guild_id} lng={lng} />
    </Stack>
  )
}
