import type { Metadata } from "next"
import { SiteStatusPage } from "@/components/site-status-page"

export const metadata: Metadata = {
  title: "404",
  robots: { index: false, follow: true },
}

/** Locale segment 404 — rendered inside SiteShell via `[lng]/layout`. */
export default function LocaleNotFoundPage() {
  return <SiteStatusPage kind="notFound" />
}
