import type { Metadata } from "next"
import { defaultLocale } from "@osutourney/i18n"
import { SiteStatusPage } from "@/components/site-status-page"

export const metadata: Metadata = {
  title: "404",
  robots: { index: false, follow: true },
}

/**
 * Root 404 (outside `[lng]`). Still themed; CTAs use the default locale.
 * Most misses hit `[lng]/not-found` after middleware locale redirect.
 */
export default function RootNotFoundPage() {
  return <SiteStatusPage kind="notFound" lng={defaultLocale} />
}
