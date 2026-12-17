import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { Button, cn } from "@osutourney/ui"
import Link from "next/link"
import { SITE_CONTENT_MAX } from "@/components/site-content"
import { DONATION_MONTHLY_USD, formatUsd } from "@/lib/plan-pricing"
import "@/components/shells/site-marketing-landing.css"
import "@/components/shells/site-billing-pricing.css"

type Params = { lng: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return {
    title: t(lng, "pricing.title"),
    description: t(lng, "pricing.subtitle"),
    openGraph: {
      title: t(lng, "pricing.title"),
      description: t(lng, "pricing.subtitle"),
    },
    alternates: { canonical: `/${lng}/pricing` },
  }
}

const FREE_BULLETS = [
  "pricing.freeBullet1",
  "pricing.freeBullet2",
  "pricing.freeBullet3",
  "pricing.freeBullet4",
  "pricing.freeBullet5",
] as const

const DONOR_BULLETS = [
  "pricing.donorBullet1",
  "pricing.donorBullet2",
  "pricing.donorBullet3",
  "pricing.donorBullet4",
] as const

export default async function PricingPage({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  const amount = formatUsd(DONATION_MONTHLY_USD, lng)

  return (
    <div className="landing-page site-billing-pricing__site-page-shell">
      <section className="site-billing-pricing__hero">
        <div className={cn("site-billing-pricing__hero-inner", SITE_CONTENT_MAX)}>
          <p className="site-billing-pricing__brand">OsuTourney</p>
          <h1 className="site-billing-pricing__h1-strong">{t(lng, "pricing.title")}</h1>
          <p className="site-billing-pricing__p-2">{t(lng, "pricing.subtitle")}</p>
          <div className="site-billing-pricing__hero-cta">
            <Button
              size="lg"
              className="site-billing-pricing__link-button-2"
              render={<Link href={`/${lng}/checkout`} />}
            >
              {t(lng, "pricing.donateCta")}
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="site-billing-pricing__link-button"
              render={<Link href={`/${lng}/dashboard`} />}
            >
              {t(lng, "pricing.openDashboard")}
            </Button>
          </div>
        </div>
      </section>

      <section className={cn("site-billing-pricing__section-2", SITE_CONTENT_MAX)}>
        <div className="site-billing-pricing__compare">
          <article className="site-billing-pricing__donation-card">
            <h2 className="site-billing-pricing__h2-strong">{t(lng, "pricing.freeTitle")}</h2>
            <p className="site-billing-pricing__p-3">{t(lng, "pricing.freeBody")}</p>
            <ul className="site-billing-pricing__benefit-list">
              {FREE_BULLETS.map((key) => (
                <li key={key} className="site-billing-pricing__text">
                  <span className="site-billing-pricing__icon-check-icon" aria-hidden>✓</span>
                  <span>{t(lng, key)}</span>
                </li>
              ))}
            </ul>
          </article>

          <article className="site-billing-pricing__donation-card site-billing-pricing__donation-card--donor">
            <h2 className="site-billing-pricing__h2-strong">{t(lng, "pricing.donorTitle")}</h2>
            <p className="site-billing-pricing__p-strong">{amount}</p>
            <p className="site-billing-pricing__p">{t(lng, "pricing.billing.perMonth")}</p>
            <p className="site-billing-pricing__p-3">{t(lng, "pricing.duration")}</p>
            <p className="site-billing-pricing__p-3">{t(lng, "pricing.donorBody")}</p>
            <ul className="site-billing-pricing__benefit-list">
              {DONOR_BULLETS.map((key) => (
                <li key={key} className="site-billing-pricing__text">
                  <span className="site-billing-pricing__icon-check-icon" aria-hidden>✓</span>
                  <span>{t(lng, key)}</span>
                </li>
              ))}
            </ul>
            <Button
              className="site-billing-pricing__link-button-2"
              render={<Link href={`/${lng}/checkout`} />}
            >
              {t(lng, "pricing.donateCta")}
            </Button>
          </article>
        </div>

        <div className="site-billing-pricing__box-3">
          <h2 className="site-billing-pricing__compare-title">{t(lng, "pricing.donationNoteTitle")}</h2>
          <p className="site-billing-pricing__p">{t(lng, "pricing.donationNote")}</p>
          <p className="site-billing-pricing__p-3">
            {t(lng, "pricing.licenseNote")}{" "}
            <Link href={`/${lng}/license`} className="site-billing-pricing__link">
              {t(lng, "footer.license")}
            </Link>
            .
          </p>
        </div>
      </section>
    </div>
  )
}
