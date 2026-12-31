"use client"

import { Button, cn } from "@osutourney/ui"
import { IconArrowRight, IconCheck, IconX } from "@tabler/icons-react"
import Link from "next/link"
import { SITE_CONTENT_MAX } from "@/components/site-content"
import { formatUsd } from "@/features/license/format-usd"
import { LandingBracket } from "@/features/site/landing-bracket"
import { LandingShot } from "@/features/site/landing-shot"
import { MARQUEE, PROBLEMS, ROLES, SUPPORT_TEASERS, TOUR, localeHref } from "@/features/site/landing-model"
import type { LandingPageModel } from "@/features/site/use-landing-page"

export function LandingView({ model }: { model: LandingPageModel }) {
  const { lng, t, tournamentsHref, startTournament } = model
  const refereeHref = localeHref(lng, "/referee")

  return (
    <div className="landing-page landing">
      <section className={cn("landing__hero", SITE_CONTENT_MAX)}>
        <div className="landing__intro">
          <div>
            <h1 className="landing-fade-up landing__title">{t("landing.title")}</h1>
            <p className="landing-fade-up landing-delay-1 landing__lead">{t("landing.subtitle")}</p>
            <div className="landing-fade-up landing-delay-2 landing__actions">
              {startTournament(t("landing.ctaStart"))}
              <Link href={tournamentsHref} className="landing__link">
                {t("landing.ctaTourneys")}
                <IconArrowRight aria-hidden />
              </Link>
            </div>
            <p className="landing-fade-up landing-delay-3 landing__note">{t("landing.heroNote")}</p>
          </div>
          <LandingBracket />
        </div>
        <div className="landing__stage">
          <LandingShot lng={lng} name="portal" alt={t("landing.heroAlt")} />
        </div>
      </section>

      <div className="landing__marquee" aria-hidden>
        {MARQUEE.map((row, index) => (
          <div key={index} className={cn("landing__marquee-row", index % 2 === 1 && "landing__marquee-row--back")}>
            {/* Twice, so the band has no end while it moves. */}
            {[0, 1].map((copy) => (
              <span key={copy} className="landing__marquee-set">
                {row.map((token) => (
                  <span key={token.text} className={`landing__token landing__token--${token.tone}`}>{token.text}</span>
                ))}
              </span>
            ))}
          </div>
        ))}
      </div>

      <section className={cn("landing__section landing__split", SITE_CONTENT_MAX)}>
        <div className="landing__copy">
          <h2 className="landing__heading">{t("landing.problem.title")}</h2>
          <p className="landing__text">{t("landing.problem.body")}</p>
        </div>
        <ul className="landing__problems">
          {PROBLEMS.map((key) => (
            <li key={key} className="landing__problem">
              <p className="landing__before">
                <IconX aria-label={t("landing.problem.before")} />
                {t(`landing.problem.${key}.before`)}
              </p>
              <p className="landing__after">
                <IconCheck aria-label={t("landing.problem.after")} />
                {t(`landing.problem.${key}.after`)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {TOUR.map((name, index) => (
        <section
          key={name}
          className={cn("landing__section landing__tour", index % 2 === 1 && "landing__tour--flip", SITE_CONTENT_MAX)}
        >
          <div className="landing__copy">
            <h2 className="landing__heading">{t(`landing.tour.${name}.title`)}</h2>
            <p className="landing__text">{t(`landing.tour.${name}.body`)}</p>
            <ul className="landing__ticks">
              {["a", "b", "c"].map((point) => (
                <li key={point}>
                  <IconCheck aria-hidden />
                  {t(`landing.tour.${name}.${point}`)}
                </li>
              ))}
            </ul>
          </div>
          <LandingShot lng={lng} name={name} alt={t(`landing.tour.${name}.alt`)} />
        </section>
      ))}

      <section className={cn("landing__section landing__split", SITE_CONTENT_MAX)}>
        <div className="landing__copy">
          <h2 className="landing__heading">{t("landing.referee.title")}</h2>
          <p className="landing__text">{t("landing.referee.body")}</p>
          <ul className="landing__ticks">
            {["a", "b"].map((point) => (
              <li key={point}>
                <IconCheck aria-hidden />
                {t(`landing.referee.${point}`)}
              </li>
            ))}
          </ul>
          <Link href={refereeHref} className="landing__link">
            OsuTourney Referee
            <IconArrowRight aria-hidden />
          </Link>
        </div>
        <figure className="landing__chat">
          <figcaption>{t("landing.referee.chat")}</figcaption>
          <p><b className="landing__nick--cool">Autoreferee</b> {t("landing.referee.l1")}</p>
          <p><b className="landing__nick--warm">mizu</b> <code>{t("landing.referee.l2")}</code></p>
          <p><b className="landing__nick--cool">Autoreferee</b> {t("landing.referee.l3")}</p>
          <p><b>Referee</b> {t("landing.referee.l4")}</p>
        </figure>
      </section>

      <section className={cn("landing__section", SITE_CONTENT_MAX)}>
        <h2 className="landing__heading">{t("landing.roles.title")}</h2>
        <ul className="landing__roles">
          {ROLES.map((role) => (
            <li key={role}>
              <h3 className="landing__role">{t(`landing.roles.${role}.name`)}</h3>
              <p className="landing__text">{t(`landing.roles.${role}.body`)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={cn("landing__section", SITE_CONTENT_MAX)}>
        <h2 className="landing__heading">{t("landing.plansTitle")}</h2>
        <p className="landing__text">{t("landing.plansSubtitle")}</p>
        <ul className="landing__plans">
          {SUPPORT_TEASERS.map((teaser) => (
            <li key={teaser.key}>
              <Link
                href={localeHref(lng, teaser.href)}
                className={cn("landing__plan", teaser.featured && "landing__plan--featured")}
              >
                <h3 className="landing__role">{t(`landing.plans.${teaser.key}.name`)}</h3>
                <p className="landing__price">
                  {formatUsd(teaser.price, lng)}
                  {teaser.price > 0 ? <span>{t("landing.perEdition")}</span> : null}
                </p>
                <p className="landing__text">{t(`landing.plans.${teaser.key}.body`)}</p>
                <span className="landing__link">
                  {t(`landing.plans.${teaser.key}.cta`)}
                  <IconArrowRight aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={cn("landing__close", SITE_CONTENT_MAX)}>
        <h2 className="landing__title landing__title--close">{t("landing.closeTitle")}</h2>
        <p className="landing__lead">{t("landing.closeSubtitle")}</p>
        <div className="landing__actions">
          {startTournament(t("landing.ctaCreate"))}
          <Button size="lg" variant="outline" render={<Link href={tournamentsHref} />}>
            {t("landing.ctaTourneys")}
          </Button>
        </div>
      </section>
    </div>
  )
}
