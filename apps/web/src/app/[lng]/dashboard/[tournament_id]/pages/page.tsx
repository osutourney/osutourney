"use client"

import { Heading } from "@osutourney/ui"
import { useParams } from "next/navigation"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SitePagesEditor } from "@/features/site-pages/site-pages-editor"

export default function TournamentPagesPage() {
  const { tournament_id } = useParams<{ tournament_id: string }>()
  const { t } = useSiteI18n()
  return (
    <>
      <Heading level={2}>{t("dashboard:sitePages.title")}</Heading>
      <SitePagesEditor scope={{ kind: "tournament", id: tournament_id }} />
    </>
  )
}
