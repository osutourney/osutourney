"use client"

import { Button } from "@osutourney/ui"
import { IconSparkles } from "@tabler/icons-react"
import Link from "next/link"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { localeHref, TOURNAMENTS_HREF } from "@/features/site/landing-model"

export function useLandingPage() {
  const { lng, t } = useSiteI18n()
  const { user, login, loading } = useAuth()
  const dashboardHref = localeHref(lng, "/dashboard")
  const tournamentsHref = localeHref(lng, TOURNAMENTS_HREF)

  const startTournament = (label: string) => {
    if (!loading && !user) {
      return (
        <Button
          size="lg"
          className="site-marketing-landing__cta-primary"
          onClick={() => login(`${window.location.origin}${dashboardHref}`)}
        >
          <IconSparkles data-icon="inline-start" />
          {label}
        </Button>
      )
    }
    return (
      <Button
        size="lg"
        className="site-marketing-landing__cta-primary"
        render={<Link href={dashboardHref} />}
      >
        <IconSparkles data-icon="inline-start" />
        {label}
      </Button>
    )
  }

  return {
    lng,
    t,
    dashboardHref,
    tournamentsHref,
    startTournament,
  }
}

export type LandingPageModel = ReturnType<typeof useLandingPage>
