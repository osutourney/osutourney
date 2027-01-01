"use client"

import { IconCalendarTime, IconFlag, IconListCheck, IconTicket, IconWorld } from "@tabler/icons-react"
import type { ReactNode } from "react"
import { CountryFlagList } from "@/components/country-flag-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import type { TournamentCard } from "@/features/site/api"

const text = (value: unknown) => (typeof value === "string" && value ? value : null)

/**
 * What is happening in the featured edition: live matches, how far it is, the next match,
 * signups and who may play. Each line shows only when it has something to say.
 */
export function TournamentPulse({ card, timezone }: { card: TournamentCard; timezone: string }) {
  const { lng, t } = useSiteI18n()
  const when = (value: string, options: Intl.DateTimeFormatOptions) => {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return null
    try {
      return new Intl.DateTimeFormat(lng, { ...options, timeZone: timezone }).format(date)
    } catch {
      return new Intl.DateTimeFormat(lng, options).format(date)
    }
  }
  const live = Number(card.matches_live) || 0
  const total = Number(card.matches) || 0
  const done = Math.min(Number(card.matches_finished) || 0, total)
  const rounds = Number(card.rounds) || 0
  const next = text(card.next_match_at)
  const round = text(card.current_round)
  const opens = text(card.registration_opens_at)
  const closes = text(card.registration_closes_at)
  const now = Date.now()
  const resolveSignups = () => {
    if (card.status === "completed" || card.status === "draft") return null
    if (opens && new Date(opens).getTime() > now) {
      return t("tournaments.signupsOpen", { date: when(opens, { day: "numeric", month: "short" }) ?? "" })
    }
    if (closes && new Date(closes).getTime() > now) {
      return t("tournaments.signupsClose", { date: when(closes, { day: "numeric", month: "short" }) ?? "" })
    }
    return null
  }
  const signups = resolveSignups()
  const countries = Array.isArray(card.countries) ? card.countries.map(String) : []

  const lines = [
    round && { key: "round", accent: "amber", Icon: IconFlag, label: t("tournaments.pulseRound"), value: round },
    next && {
      key: "next",
      accent: "sky",
      Icon: IconCalendarTime,
      label: t("tournaments.pulseNext"),
      value: when(next, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
    },
    signups && { key: "signups", accent: "teal", Icon: IconTicket, label: t("tournaments.cardRegistration"), value: signups },
    rounds > 0 && {
      key: "rounds",
      accent: "violet",
      Icon: IconListCheck,
      label: t("tournaments.pulseRounds"),
      value: `${Number(card.rounds_completed) || 0} / ${rounds}`,
    },
    card.edition_id != null && {
      key: "countries",
      accent: "rose",
      Icon: IconWorld,
      label: t("tournaments.cardCountries"),
      value: countries.length === 0 ? t("tournaments.allCountries") : <CountryFlagList codes={countries} />,
    },
  ].filter((line) => Boolean(line)) as { key: string; accent: string; Icon: typeof IconWorld; label: string; value: ReactNode }[]

  return (
    <div className="tournament-pulse">
      {live > 0 ? (
        <p className="tournament-pulse__live" data-accent="rose">
          {t("tournaments.pulseLive", { count: live })}
        </p>
      ) : null}
      {total > 0 ? (
        <div className="tournament-pulse__progress" data-accent="teal">
          <span>{t("tournaments.pulseProgress", { done, total })}</span>
          <strong>{Math.round((done / total) * 100)}%</strong>
          <progress value={done} max={total} />
        </div>
      ) : null}
      {lines.length > 0 ? (
        <dl className="tournament-pulse__lines">
          {lines.map(({ key, accent, Icon, label, value }) => (
            <div key={key} data-accent={accent}>
              <Icon size={16} aria-hidden />
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  )
}
