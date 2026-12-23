"use client"

import { PrefetchLink } from "@/components/prefetch-link"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Manager-faithful “Powered by OsuTourney” footer line for public app sidebars. */
export function ShellPoweredBy({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  return (
    <p className="app-sidebar__powered">
      {t("edition.poweredBy")}{" "}
      <PrefetchLink href={`/${lng}`} className="app-sidebar__powered-link">
        {t("common:brand")}
      </PrefetchLink>
    </p>
  )
}
