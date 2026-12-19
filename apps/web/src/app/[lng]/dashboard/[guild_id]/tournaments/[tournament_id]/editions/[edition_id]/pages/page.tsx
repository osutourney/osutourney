"use client"

import { Heading } from "@osutourney/ui"
import { useParams } from "next/navigation"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SitePagesEditor } from "@/features/site-pages/site-pages-editor"

export default function EditionPagesPage() {
  const { edition_id } = useParams<{ edition_id: string }>()
  const { t } = useSiteI18n()
  return (
    <>
      <Heading level={2}>{t("dashboard:sitePages.title")}</Heading>
      <SitePagesEditor scope={{ kind: "edition", id: edition_id }} />
    </>
  )
}
