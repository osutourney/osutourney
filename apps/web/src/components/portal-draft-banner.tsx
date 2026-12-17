"use client"

import { Text } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function PortalDraftBanner({ lng }: { lng?: string }) {
  const { t } = useSiteI18n(lng)
  return (
    <div className="portal-draft-banner" role="status">
      <Text>{t("edition.draftPreviewBanner")}</Text>
    </div>
  )
}
