"use client"

import {
  Button,
  EmptyState,
  LoadingState,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { EditionSummaryCard } from "@/components/edition-summary-card"
import { EntityThumb } from "@/components/entity-thumb"
import { VerifiedMark } from "@/components/verified-mark"
import { getSiteTournament, listSiteEditions, type TournamentCard } from "@/features/site/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { editionDatesLabel, editionFactChips, editionHosts } from "@/lib/edition-card"
import { toEntityId } from "@/lib/public-id"
import "@/components/shells/shell.css"
import "@/components/shells/site-tournament-site-detail.css"

function pickString(card: TournamentCard, keys: string[]) {
  for (const key of keys) {
    const v = card[key]
    if (typeof v === "string" && v.trim()) return v
  }
  return undefined
}

function pickNumber(card: TournamentCard, keys: string[]) {
  for (const key of keys) {
    const v = card[key]
    if (typeof v === "number") return v
    if (typeof v === "string" && v.trim() && !Number.isNaN(Number(v))) return Number(v)
  }
  return undefined
}

function pickBool(card: TournamentCard, keys: string[]) {
  for (const key of keys) {
    const v = card[key]
    if (typeof v === "boolean") return v
  }
  return undefined
}

/** Hero + edition cards used by the tournament hub and `module_edition_grid`. */
export function TournamentEditionGrid({
  lng,
  tournamentId,
  initialTournament,
  initialEditions,
  showHero = true,
}: {
  lng: string
  tournamentId: string
  initialTournament?: Record<string, unknown> | null
  initialEditions?: unknown[] | null
  showHero?: boolean
}) {
  const { t } = useSiteI18n(lng)
  const tournament = useQuery({
    queryKey: ["site-tournament", tournamentId],
    queryFn: () => getSiteTournament(tournamentId),
    initialData: initialTournament ?? undefined,
  })
  const editions = useQuery({
    queryKey: ["site-editions", tournamentId],
    queryFn: () => listSiteEditions(toEntityId(tournamentId)),
    initialData: initialEditions ?? undefined,
  })

  if (tournament.isLoading && !tournament.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const card = (tournament.data ?? { id: tournamentId }) as TournamentCard
  const rows = (editions.data ?? []) as Record<string, unknown>[]

  const name = pickString(card, ["name", "title"]) ?? "Tournament"
  const shortName = pickString(card, ["short_name", "shortName"])
  const icon = pickString(card, ["icon", "logoUrl", "logo"])
  const banner =
    pickString(card, ["banner", "bannerUrl", "cover", "coverUrl"]) ?? icon
  const tagline =
    pickString(card, ["tagline"]) ??
    (typeof card.description === "string" ? card.description : undefined)
  const gamemode = pickString(card, ["gamemode", "game_mode", "mode"])
  const format = pickString(card, ["format"])
  const teamSize = pickNumber(card, ["team_size", "teamSize"])
  const isVerified = pickBool(card, ["is_verified", "isVerified", "verified"])
  const featured = rows[0]
  const featuredId = featured ? String(featured.id) : null
  const featuredName =
    featured && typeof featured.name === "string" ? featured.name : null

  const meta = [
    gamemode ?? null,
    teamSize != null ? `${teamSize}v${teamSize}` : null,
    format ?? null,
  ].filter(Boolean)

  return (
    <div className="site-tournament-landing">
      {showHero ? (
        <section className="site-tournament-landing__hero">
          {banner ? (
            <img src={banner} alt="" className="site-tournament-landing__hero-art" />
          ) : (
            <div className="site-tournament-landing__hero-fallback" aria-hidden />
          )}
          <div className="site-tournament-landing__hero-veil" aria-hidden />
          <div className="site-tournament-landing__hero-inner">
            <div className="site-tournament-landing__brand">
              <EntityThumb
                kind="icon"
                src={icon}
                name={name}
                className="site-tournament-landing__brand-thumb"
              />
              <span>{(shortName || name).toUpperCase()}</span>
              <VerifiedMark show={isVerified} />
            </div>
            <h1 className="site-tournament-landing__title">{name}</h1>
            {tagline ? (
              <p className="site-tournament-landing__subtitle">{tagline}</p>
            ) : null}
            {meta.length ? (
              <p className="site-tournament-landing__meta">{meta.join(" · ")}</p>
            ) : null}
            <div className="site-tournament-landing__cta">
              {featuredId ? (
                <Button
                  render={
                    <Link href={`/${lng}/tournaments/${tournamentId}/editions/${featuredId}`} />
                  }
                >
                  {featuredName
                    ? t("tournaments.openEdition", { name: featuredName })
                    : t("tournaments.openLatestEdition")}
                </Button>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <section className="site-tournament-landing__editions">
        <div className="site-tournament-landing__editions-head">
          <h2 className="site-tournament-landing__editions-title">{t("tournaments.editionsTitle")}</h2>
          <p className="site-tournament-landing__editions-desc">{t("tournaments.editionsLead")}</p>
        </div>
        {editions.isLoading && !editions.data ? (
          <LoadingState>{t("common.loading")}</LoadingState>
        ) : null}
        {!editions.isLoading && rows.length === 0 ? (
          <EmptyState title={t("tournaments.editionsEmpty")} />
        ) : (
          <div className="site-tournament-landing__editions-grid">
            {rows.map((edition) => {
              const id = String(edition.id)
              return (
                <EditionSummaryCard
                  key={id}
                  href={`/${lng}/tournaments/${tournamentId}/editions/${id}`}
                  name={String(edition.name ?? id)}
                  status={edition.status ? t(`dashboard:editionStatus.${String(edition.status)}`) : null}
                  statusValue={edition.status ? String(edition.status) : null}
                  edition={edition}
                  tournamentName={name}
                  tournamentIcon={icon}
                  chips={editionFactChips(edition)}
                  dates={editionDatesLabel(edition, lng)}
                  hosts={editionHosts(edition)}
                />
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
