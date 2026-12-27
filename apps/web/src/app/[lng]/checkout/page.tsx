import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { cn } from "@osutourney/ui"
import { SITE_CONTENT_MAX } from "@/components/site-content"
// cn used for section shell width helper
import { CheckoutClient } from "./checkout-client"
import "@/components/shells/site-marketing-landing.css"
import "@/components/shells/site-billing-pricing.css"

type Params = { lng: string }

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return {
    title: t(lng, "checkout.title"),
    description: t(lng, "checkout.description"),
  }
}

export default async function CheckoutPage({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  return (
    <div className="landing-page site-billing-pricing__site-page-shell">
      <section className={cn("site-billing-pricing__section-2", SITE_CONTENT_MAX)}>
        <CheckoutClient lng={lng} />
      </section>
    </div>
  )
}
