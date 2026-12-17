"use client"

import { Button, cn } from "@osutourney/ui"
import {
  IconArrowRight,
  IconBrandDiscord,
  IconCalendarEvent,
  IconChartBar,
  IconClipboardCheck,
  IconLayoutDashboard,
  IconListDetails,
  IconMap2,
  IconShieldCheck,
  IconSparkles,
  IconTrophy,
  IconUsers,
  IconUsersGroup,
  IconWorld,
} from "@tabler/icons-react"
import Link from "next/link"
import { LandingImageSlot } from "@/components/landing-image-slot"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SITE_CONTENT_MAX } from "@/components/site-content"
import { DONATION_MONTHLY_USD, formatUsd } from "@/lib/plan-pricing"
import "@/components/shells/site-marketing-landing.css"

const CYCLE_STEPS = [
  "setup",
  "signups",
  "screening",
  "divisions",
  "bracket",
  "stats",
] as const

const TOURNAMENTS_HREF = "/tournaments"

const AUDIENCES = [
  { key: "hosts", Icon: IconLayoutDashboard, href: "/dashboard" },
  { key: "referees", Icon: IconClipboardCheck, href: "/referee" },
  { key: "players", Icon: IconUsersGroup, href: TOURNAMENTS_HREF },
] as const

const MATCHDAY = [
  { key: "brackets", image: "/marketing/brackets.png", Icon: IconTrophy },
  { key: "mappool", image: "/marketing/mappool.png", Icon: IconMap2 },
  { key: "draft", image: "/marketing/draft.png", Icon: IconListDetails },
  { key: "lobbies", image: "/marketing/lobbies.png", Icon: IconCalendarEvent },
  { key: "autoreferee", image: "/marketing/referee-hero.png", Icon: IconClipboardCheck },
] as const

const COMMUNITY = [
  { key: "staff", image: "/marketing/staff.png", Icon: IconUsers },
  { key: "sheets", image: "/marketing/team-sheet.png", Icon: IconUsersGroup },
  { key: "screening", image: "/marketing/screening.png", Icon: IconShieldCheck },
  { key: "stats", image: "/marketing/stats.png", Icon: IconChartBar },
] as const

const SUPPORT_TEASERS = [
  { key: "free", price: 0, href: "/dashboard", featured: false },
  {
    key: "donation",
    price: DONATION_MONTHLY_USD,
    href: "/pricing",
    featured: true,
  },
] as const

function localeHref(lng: string, path: string) {
  const normalized = path.startsWith("/") ? path : `/${path}`
  return `/${lng}${normalized}`
}

export function LandingClient() {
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

  return (
    <div className="landing-page site-marketing-landing__site-page-shell">
      <section className="site-marketing-landing__hero">
        <div className="site-marketing-landing__hero-glow" aria-hidden />
        <div className={cn("site-marketing-landing__hero-grid", SITE_CONTENT_MAX)}>
          <div className="site-marketing-landing__hero-copy">
            <p className="landing-fade-up site-marketing-landing__brand">
              <img
                src="/brand/logo-mark.svg"
                alt=""
                width={36}
                height={36}
                className="site-marketing-landing__brand-mark"
              />
              OsuTourney
            </p>
            <h1 className="landing-fade-up landing-delay-1 site-marketing-landing__title">
              {t("landing.title")}
            </h1>
            <p className="landing-fade-up landing-delay-2 site-marketing-landing__lead">
              {t("landing.subtitle")}
            </p>
            <div className="landing-fade-up landing-delay-3 site-marketing-landing__actions">
              {startTournament(t("landing.ctaStart"))}
              <Button
                size="lg"
                variant="outline"
                className="site-marketing-landing__cta-secondary"
                render={<Link href={tournamentsHref} />}
              >
                <IconWorld data-icon="inline-start" />
                {t("landing.ctaTourneys")}
              </Button>
            </div>
            <ul className="landing-fade-up landing-delay-3 site-marketing-landing__badges">
              <li className="site-marketing-landing__badge">
                <IconBrandDiscord className="site-marketing-landing__badge-icon" aria-hidden />
                {t("landing.badgeDiscord")}
              </li>
              <li className="site-marketing-landing__badge">
                {t("landing.badgeOsu")}
              </li>
            </ul>
          </div>
          <div className="landing-rise site-marketing-landing__hero-art">
            <LandingImageSlot
              src="/marketing/hero.png"
              alt={t("landing.imageHero")}
              aspectRatio="16 / 10"
              placeholderLabel={t("landing.imageHero")}
              className="site-marketing-landing__frame"
            />
          </div>
        </div>
      </section>

      <section className="site-marketing-landing__band">
        <div className={cn("site-marketing-landing__section", SITE_CONTENT_MAX)}>
          <header className="site-marketing-landing__header">
            <p className="site-marketing-landing__eyebrow">{t("landing.cycleEyebrow")}</p>
            <h2 className="site-marketing-landing__heading">{t("landing.cycleTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.cycleSubtitle")}</p>
          </header>
          <ol className="site-marketing-landing__cycle">
            {CYCLE_STEPS.map((step, index) => (
              <li key={step} className="site-marketing-landing__cycle-step">
                <span className="site-marketing-landing__cycle-index">{index + 1}</span>
                <h3 className="site-marketing-landing__card-title">
                  {t(`landing.cycle.${step}.title`)}
                </h3>
                <p className="site-marketing-landing__card-body">
                  {t(`landing.cycle.${step}.body`)}
                </p>
              </li>
            ))}
          </ol>
          <LandingImageSlot
            src="/marketing/lifecycle.png"
            alt=""
            aspectRatio="16 / 7"
            placeholderLabel={t("landing.cycleTitle")}
            className="landing-rise site-marketing-landing__frame site-marketing-landing__wide-frame"
          />
        </div>
      </section>

      <section>
        <div className={cn("site-marketing-landing__section", SITE_CONTENT_MAX)}>
          <header className="site-marketing-landing__header">
            <p className="site-marketing-landing__eyebrow">{t("landing.audienceEyebrow")}</p>
            <h2 className="site-marketing-landing__heading">{t("landing.audienceTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.audienceSubtitle")}</p>
          </header>
          <ul className="site-marketing-landing__cards-3">
            {AUDIENCES.map(({ key, Icon, href }) => (
              <li key={key} className="site-marketing-landing__card">
                <span className="site-marketing-landing__icon-wrap">
                  <Icon className="site-marketing-landing__icon" aria-hidden />
                </span>
                <h3 className="site-marketing-landing__card-title">
                  {t(`landing.audience.${key}.title`)}
                </h3>
                <p className="site-marketing-landing__card-body">
                  {t(`landing.audience.${key}.body`)}
                </p>
                <Link href={localeHref(lng, href)} className="site-marketing-landing__text-link">
                  {t(`landing.audience.${key}.link`)}
                  <IconArrowRight className="site-marketing-landing__arrow" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="site-marketing-landing__band">
        <div className={cn("site-marketing-landing__split", SITE_CONTENT_MAX)}>
          <LandingImageSlot
            src="/marketing/portal.png"
            alt=""
            aspectRatio="16 / 10"
            placeholderLabel={t("landing.portalTitle")}
            className="landing-rise site-marketing-landing__frame"
          />
          <div className="site-marketing-landing__split-copy">
            <p className="site-marketing-landing__eyebrow">{t("landing.portalEyebrow")}</p>
            <h2 className="site-marketing-landing__heading">{t("landing.portalTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.portalBody")}</p>
            <ul className="site-marketing-landing__ticks">
              {(["share", "live", "brand"] as const).map((item) => (
                <li key={item}>{t(`landing.portalPoints.${item}`)}</li>
              ))}
            </ul>
            <Link href={tournamentsHref} className="site-marketing-landing__text-link">
              {t("landing.portalLink")}
              <IconArrowRight className="site-marketing-landing__arrow" />
            </Link>
          </div>
        </div>
      </section>

      <section>
        <div className={cn("site-marketing-landing__section", SITE_CONTENT_MAX)}>
          <header className="site-marketing-landing__header">
            <p className="site-marketing-landing__eyebrow">{t("landing.matchdayEyebrow")}</p>
            <h2 className="site-marketing-landing__heading">{t("landing.matchdayTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.matchdaySubtitle")}</p>
          </header>
          <ul className="site-marketing-landing__features">
            {MATCHDAY.map(({ key, image, Icon }, index) => (
              <li
                key={key}
                className={cn(
                  "landing-rise site-marketing-landing__feature",
                  index % 2 === 1 && "site-marketing-landing__feature--reverse",
                )}
              >
                <LandingImageSlot
                  src={image}
                  alt=""
                  aspectRatio="16 / 10"
                  placeholderLabel={t(`landing.matchday.${key}.title`)}
                  className="site-marketing-landing__frame"
                />
                <div className="site-marketing-landing__feature-copy">
                  <span className="site-marketing-landing__icon-wrap">
                    <Icon className="site-marketing-landing__icon" aria-hidden />
                  </span>
                  <h3 className="site-marketing-landing__feature-title">
                    {t(`landing.matchday.${key}.title`)}
                  </h3>
                  <p className="site-marketing-landing__card-body">
                    {t(`landing.matchday.${key}.body`)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="site-marketing-landing__band">
        <div className={cn("site-marketing-landing__section", SITE_CONTENT_MAX)}>
          <header className="site-marketing-landing__header">
            <p className="site-marketing-landing__eyebrow">{t("landing.communityEyebrow")}</p>
            <h2 className="site-marketing-landing__heading">{t("landing.communityTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.communitySubtitle")}</p>
          </header>
          <ul className="site-marketing-landing__cards-2">
            {COMMUNITY.map(({ key, image, Icon }) => (
              <li key={key} className="site-marketing-landing__media-card">
                <LandingImageSlot
                  src={image}
                  alt=""
                  aspectRatio="16 / 10"
                  placeholderLabel={t(`landing.community.${key}.title`)}
                  className="site-marketing-landing__frame-top"
                />
                <div className="site-marketing-landing__media-body">
                  <span className="site-marketing-landing__icon-wrap">
                    <Icon className="site-marketing-landing__icon" aria-hidden />
                  </span>
                  <h3 className="site-marketing-landing__card-title">
                    {t(`landing.community.${key}.title`)}
                  </h3>
                  <p className="site-marketing-landing__card-body">
                    {t(`landing.community.${key}.body`)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <div className={cn("site-marketing-landing__split", SITE_CONTENT_MAX)}>
          <div className="site-marketing-landing__split-copy">
            <p className="site-marketing-landing__eyebrow">{t("landing.discordEyebrow")}</p>
            <h2 className="site-marketing-landing__heading">{t("landing.discordTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.discordBody")}</p>
            <div className="site-marketing-landing__actions">
              <Button
                size="lg"
                className="site-marketing-landing__cta-primary"
                render={<Link href={dashboardHref} />}
              >
                <IconBrandDiscord data-icon="inline-start" />
                {t("landing.ctaServers")}
              </Button>
            </div>
          </div>
          <LandingImageSlot
            src="/marketing/discord.png"
            alt=""
            aspectRatio="16 / 10"
            placeholderLabel={t("landing.discordTitle")}
            className="landing-rise site-marketing-landing__frame"
          />
        </div>
      </section>

      <section className="site-marketing-landing__band">
        <div className={cn("site-marketing-landing__split site-marketing-landing__split--flip", SITE_CONTENT_MAX)}>
          <div className="site-marketing-landing__split-copy">
            <p className="site-marketing-landing__eyebrow">{t("landing.refereeEyebrow")}</p>
            <h2 className="site-marketing-landing__heading">{t("landing.refereeTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.refereeBody")}</p>
            <div className="site-marketing-landing__actions">
              <Button
                size="lg"
                className="site-marketing-landing__cta-primary"
                render={<Link href={`${localeHref(lng, "/referee")}#download`} />}
              >
                {t("landing.ctaDownload")}
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="site-marketing-landing__cta-secondary"
                render={<Link href={localeHref(lng, "/referee")} />}
              >
                {t("landing.ctaLearnMore")}
              </Button>
            </div>
          </div>
          <LandingImageSlot
            src="/marketing/referee-hero.png"
            alt=""
            aspectRatio="16 / 10"
            placeholderLabel={t("landing.refereeEyebrow")}
            className="landing-rise site-marketing-landing__frame"
          />
        </div>
      </section>

      <section className="site-marketing-landing__plans">
        <div className="site-marketing-landing__hero-glow" aria-hidden />
        <div className={cn("site-marketing-landing__section", SITE_CONTENT_MAX)}>
          <header className="site-marketing-landing__header">
            <p className="site-marketing-landing__eyebrow">{t("landing.plansEyebrow")}</p>
            <h2 className="site-marketing-landing__heading">{t("landing.plansTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.plansSubtitle")}</p>
          </header>
          <ul className="site-marketing-landing__cards-2">
            {SUPPORT_TEASERS.map((teaser) => (
              <li key={teaser.key}>
                <Link
                  href={localeHref(lng, teaser.href)}
                  className={cn(
                    "site-marketing-landing__plan",
                    teaser.featured && "site-marketing-landing__plan--featured",
                  )}
                >
                  <div className="site-marketing-landing__plan-head">
                    <h3 className="site-marketing-landing__card-title">
                      {t(`landing.plans.${teaser.key}.name`)}
                    </h3>
                    <p className="site-marketing-landing__price">
                      {formatUsd(teaser.price, lng)}
                      {teaser.price > 0 ? (
                        <span className="site-marketing-landing__price-note">
                          {t("landing.perMonth")}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <p className="site-marketing-landing__card-body">
                    {t(`landing.plans.${teaser.key}.body`)}
                  </p>
                  <span className="site-marketing-landing__text-link">
                    {t(`landing.plans.${teaser.key}.cta`)}
                    <IconArrowRight className="site-marketing-landing__arrow" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="site-marketing-landing__compare">
            <Link href={localeHref(lng, "/pricing")} className="site-marketing-landing__text-link">
              {t("landing.plansCompare")}
            </Link>
          </p>
        </div>
      </section>

      <section className="site-marketing-landing__close">
        <div className="site-marketing-landing__hero-glow" aria-hidden />
        <div className={cn("site-marketing-landing__section site-marketing-landing__close-inner", SITE_CONTENT_MAX)}>
          <LandingImageSlot
            src="/marketing/cta.png"
            alt=""
            aspectRatio="16 / 7"
            placeholderLabel={t("landing.ctaTitle")}
            className="site-marketing-landing__frame site-marketing-landing__wide-frame"
          />
          <header className="site-marketing-landing__header site-marketing-landing__header--center">
            <h2 className="site-marketing-landing__heading">{t("landing.ctaTitle")}</h2>
            <p className="site-marketing-landing__subhead">{t("landing.ctaSubtitle")}</p>
          </header>
          <div className="site-marketing-landing__close-actions">
            {startTournament(t("landing.ctaCreate"))}
            <Button
              size="lg"
              variant="outline"
              className="site-marketing-landing__cta-secondary"
              render={<Link href={tournamentsHref} />}
            >
              <IconWorld data-icon="inline-start" />
              {t("landing.ctaTourneys")}
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
}
