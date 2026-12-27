import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { JsonLd } from "@/components/seo/json-ld"
import {
  organizationJsonLd,
  publicPageMetadata,
  webSiteJsonLd,
} from "@/lib/site-seo"
import { LandingClient } from "./landing-client"

type Params = { lng: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return publicPageMetadata({
    lng,
    pathWithoutLng: "",
    title: { absolute: "OsuTourney" },
    description: t(lng, "landing.subtitle"),
    image: "/marketing/hero.png",
  })
}

export default async function LandingPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng } = await params
  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={webSiteJsonLd(lng)} />
      <LandingClient />
    </>
  )
}
