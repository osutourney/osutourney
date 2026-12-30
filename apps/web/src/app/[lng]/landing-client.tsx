"use client"

import "@/components/shells/site-marketing-landing.css"
import "@/components/shells/landing.css"
import { useLandingPage } from "@/features/site/use-landing-page"
import { LandingView } from "@/features/site/landing-view"

export function LandingClient() {
  const model = useLandingPage()

  return <LandingView model={model} />
}
