"use client"

import { Button, cn } from "@osutourney/ui"
import {
  IconBrandApple,
  IconBrandWindows,
  IconDeviceDesktop,
  IconExternalLink,
} from "@tabler/icons-react"
import Link from "next/link"
import { useState } from "react"
import { LandingImageSlot } from "@/components/landing-image-slot"
import { SITE_CONTENT_MAX } from "@/components/site-content"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { OSUTOURNEY_REFEREE_RELEASES_URL } from "@/lib/osutourney-links"
import "@/components/shells/site-marketing-landing.css"
import "@/components/shells/site-marketing-referee.css"

type RefereeOs = "windows" | "macos" | "linux"

const OS_ORDER: RefereeOs[] = ["windows", "macos", "linux"]

const OS_ICONS = {
  windows: IconBrandWindows,
  macos: IconBrandApple,
  linux: IconDeviceDesktop,
} as const

export function RefereeClient({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  const [os, setOs] = useState<RefereeOs | null>(null)

  return (
    <div className="landing-page site-marketing-referee__site-page-shell">
      <section className="site-marketing-referee__section">
        <div className="site-marketing-referee__overlay" aria-hidden />
        <div className={cn("site-marketing-referee__grid", SITE_CONTENT_MAX)}>
          <div className="site-marketing-referee__copy">
            <p className="site-marketing-referee__p-strong">{t("referee.eyebrow")}</p>
            <h1 className="site-marketing-referee__h1-strong">{t("referee.title")}</h1>
            <p className="site-marketing-referee__p">{t("referee.subtitle")}</p>
            <div className="site-marketing-referee__actions">
              <Button
                type="button"
                size="lg"
                className="site-marketing-referee__button"
                onClick={() => {
                  document
                    .getElementById("download")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }}
              >
                {t("referee.ctaDownload")}
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="site-marketing-referee__link-button"
                render={<Link href={`/${lng}/dashboard`} />}
              >
                {t("referee.ctaServers")}
              </Button>
            </div>
          </div>
          <LandingImageSlot
            src="/marketing/referee-hero.png"
            alt=""
            aspectRatio="16 / 10"
            placeholderLabel={t("referee.title")}
            className="landing-rise"
          />
        </div>
      </section>

      <section className={cn("site-marketing-referee__section-stack", SITE_CONTENT_MAX)}>
        <div className="site-marketing-referee__stack">
          <h2 className="site-marketing-referee__h2-strong">{t("referee.whatTitle")}</h2>
          <p className="site-marketing-referee__p-2">{t("referee.whatBody")}</p>
        </div>

        <ul className="site-marketing-referee__ul-grid">
          {(["chat", "commands", "lobbies", "sync"] as const).map((key) => (
            <li key={key} className="site-marketing-referee__li-stack">
              <h3 className="site-marketing-referee__h3-strong">
                {t(`referee.points.${key}.title`)}
              </h3>
              <p className="site-marketing-referee__p-3">{t(`referee.points.${key}.body`)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="download" className="site-marketing-referee__section-2">
        <div className={cn("site-marketing-referee__stack-2", SITE_CONTENT_MAX)}>
          <div className="site-marketing-referee__stack">
            <h2 className="site-marketing-referee__h2-strong">{t("referee.downloadTitle")}</h2>
            <p className="site-marketing-referee__p-3">{t("referee.downloadBody")}</p>
            <div className="site-marketing-referee__actions">
              <Button
                size="lg"
                className="site-marketing-referee__button"
                render={
                  <a
                    href={OSUTOURNEY_REFEREE_RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <IconExternalLink size={18} />
                <span>{t("referee.ctaReleases")}</span>
              </Button>
            </div>
            <p className="site-marketing-referee__p-4">{t("referee.releasesHint")}</p>
          </div>

          <div className="site-marketing-referee__grid-2">
            {OS_ORDER.map((target) => {
              const Icon = OS_ICONS[target]
              const selected = os === target
              return (
                <button
                  key={target}
                  type="button"
                  onClick={() => setOs(target)}
                  className={cn(
                    "site-marketing-referee__button-box",
                    selected
                      ? "site-marketing-referee__button-2"
                      : "site-marketing-referee__button-3",
                  )}
                >
                  <span
                    className={cn(
                      "site-marketing-referee__row-2",
                      selected
                        ? "site-marketing-referee__text"
                        : "site-marketing-referee__text-2",
                    )}
                  >
                    <Icon className="site-marketing-referee__icon" />
                  </span>
                  <span className="site-marketing-referee__strong">
                    {t(`referee.os.${target}`)}
                  </span>
                  <span className="site-marketing-referee__text-3">
                    {t(`referee.osPackage.${target}`)}
                  </span>
                </button>
              )
            })}
          </div>

          {os ? (
            <div className="site-marketing-referee__stack-5">
              <h3 className="site-marketing-referee__h3-strong">
                {t("referee.installTitle", { os: t(`referee.os.${os}`) })}
              </h3>
              <ol className="site-marketing-referee__install">
                {([1, 2, 3] as const).map((step) => (
                  <li key={step}>{t(`referee.install.${os}.step${step}`)}</li>
                ))}
              </ol>
              <Button
                size="lg"
                variant="outline"
                className="site-marketing-referee__link-button"
                render={
                  <a
                    href={OSUTOURNEY_REFEREE_RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <IconExternalLink size={16} />
                <span>{t("referee.openReleases")}</span>
              </Button>
            </div>
          ) : (
            <p className="site-marketing-referee__p-4">{t("referee.pickOs")}</p>
          )}
        </div>
      </section>
    </div>
  )
}
