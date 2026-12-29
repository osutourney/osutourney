import type { EditionDetailView, EditionListItemView } from '@osutourney/contracts/entity-views';
import type { SiteBundleView } from '@osutourney/contracts/read-views';
import type { Metadata } from "next"
import { type SitePageDto } from '@osutourney/contracts/site-pages';
import { readTournamentLanguage } from '@osutourney/contracts/tournament-language';
import { cache } from "react"
import { locales, resolveLocale } from "@osutourney/i18n"
import { env } from "./env"
import { toEntityId } from "./public-id"
import { serverApiGet, serverApiSend } from "./server-api"

const DEFAULT_OG_IMAGE = "/marketing/hero.png"

/** Path without locale prefix, e.g. `/tournaments` or `` for home. */
export function localeLanguages(pathWithoutLng = ""): Record<string, string> {
  const suffix = pathWithoutLng === "/" ? "" : pathWithoutLng
  const languages: Record<string, string> = {}
  for (const lng of locales) {
    languages[lng] = `/${lng}${suffix}`
  }
  return languages
}

export function absoluteUrl(path: string): string {
  const base = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")
  if (!path) return base
  return path.startsWith("http") ? path : `${base}${path.startsWith("/") ? path : `/${path}`}`
}

export function resolveOgImageUrl(image?: string | null): string {
  const src = image && String(image).trim() ? String(image).trim() : DEFAULT_OG_IMAGE
  return absoluteUrl(src)
}

export function ogImageEntries(image?: string | null): Array<{ url: string }> {
  return [{ url: resolveOgImageUrl(image) }]
}

function pickImage(...candidates: unknown[]): string | null {
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return null
}

export function publicPageMetadata(input: {
  lng: string
  /** Path after locale, e.g. `/commands` or `` for landing. */
  pathWithoutLng: string
  title: string | { absolute: string }
  description: string
  image?: string | null
  /** Favicon / app icon URL (absolute or site-relative). */
  icon?: string | null
  keywords?: string[] | null
  robots?: Metadata["robots"]
  /** The page reads the same under every locale: only the one in `lng` is announced. */
  singleLocale?: boolean
}): Metadata {
  const path = `/${input.lng}${input.pathWithoutLng}`
  const imageUrl = resolveOgImageUrl(input.image)
  const ogTitle =
    typeof input.title === "string" ? input.title : input.title.absolute
  const iconUrl =
    input.icon && String(input.icon).trim()
      ? absoluteUrl(String(input.icon).trim())
      : null
  const keywords =
    input.keywords?.map((k) => k.trim()).filter(Boolean) ?? []
  return {
    title: input.title,
    description: input.description,
    ...(keywords.length ? { keywords } : {}),
    ...(iconUrl
      ? {
          icons: {
            icon: [{ url: iconUrl }],
            shortcut: [{ url: iconUrl }],
          },
        }
      : {}),
    openGraph: {
      title: ogTitle,
      description: input.description,
      url: path,
      images: [{ url: imageUrl }],
      locale: input.lng === "en" ? "en_US" : "es_ES",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: input.description,
      images: [imageUrl],
    },
    alternates: {
      canonical: path,
      languages: input.singleLocale ? { [input.lng]: path } : localeLanguages(input.pathWithoutLng),
    },
    robots: input.robots,
  }
}

export const noIndexRobots: Metadata["robots"] = {
  index: false,
  follow: false,
  googleBot: { index: false, follow: false },
}

/**
 * Card of a tournament, once per request. Never kept between requests: it carries the settings
 * (language, colors), and a saved change has to show on the next visit.
 */
export const fetchSiteTournament = cache(async (tournamentId: number) => {
  try {
    const cards = await serverApiSend<Record<string, unknown>[]>(
      "/site/tournament-cards",
      "POST",
      { tournament_ids: [tournamentId], edition_ids: [] },
      { revalidate: false },
    )
    return (Array.isArray(cards) ? cards[0] : undefined) ?? null
  } catch {
    return null
  }
})

/**
 * Language of a tournament's public pages: the one chosen in its settings, else the visitor's.
 * `fixed` says the tournament chose it, so the page is the same under every URL locale.
 */
export async function tournamentLanguage(tournamentId: string | number, urlLng: string) {
  const card = await fetchSiteTournament(toEntityId(tournamentId))
  const chosen = readTournamentLanguage(card?.settings)
  return { lng: resolveLocale(chosen ?? urlLng), fixed: chosen !== null }
}

export async function fetchSiteEdition(editionId: string | number) {
  try {
    const id = toEntityId(editionId)
    return await serverApiGet<EditionDetailView>(`/site/editions/${id}`, {
      revalidate: 60,
      tags: [`edition:${id}`],
    })
  } catch {
    return null
  }
}

/** Public editions of a tournament, or null when they could not be read. */
export async function fetchSiteTournamentEditions(tournamentId: string) {
  try {
    const rows = await serverApiGet<EditionListItemView[]>(
      `/site/editions?tournamentId=${encodeURIComponent(tournamentId)}`,
      { revalidate: 60 },
    )
    return Array.isArray(rows) ? rows : null
  } catch {
    return null
  }
}

/** Published BBCode page of an edition (`/pages/:slug`), or null when there is none. */
export async function fetchSiteEditionPage(editionId: string | number, slug: string) {
  try {
    const id = toEntityId(editionId)
    return await serverApiGet<SitePageDto>(
      `/site/editions/${id}/pages/${encodeURIComponent(slug)}`,
      { revalidate: 60, tags: [`edition:${id}`, `edition:${id}:pages`] },
    )
  } catch {
    return null
  }
}

/** Published BBCode pages of an edition (custom pages and view overrides), or null on failure. */
export async function fetchSiteEditionPages(editionId: string | number) {
  try {
    const id = toEntityId(editionId)
    return await serverApiGet<SitePageDto[]>(`/site/editions/${id}/pages`, {
      revalidate: 60,
      tags: [`edition:${id}`, `edition:${id}:pages`],
    })
  } catch {
    return null
  }
}

/** Published custom page of a tournament (`/pages/:slug`), or null when there is none. */
export async function fetchSiteTournamentPage(tournamentId: string | number, slug: string) {
  try {
    const id = toEntityId(tournamentId)
    return await serverApiGet<SitePageDto>(
      `/site/tournaments/${id}/pages/${encodeURIComponent(slug)}`,
      { revalidate: 60, tags: [`tournament:${id}:pages`] },
    )
  } catch {
    return null
  }
}

/** Published pages of a tournament (custom pages and its home sheet), or null on failure. */
export async function fetchSiteTournamentPages(tournamentId: string | number) {
  try {
    const id = toEntityId(tournamentId)
    return await serverApiGet<SitePageDto[]>(`/site/tournaments/${id}/pages`, {
      revalidate: 60,
      tags: [`tournament:${id}:pages`],
    })
  } catch {
    return null
  }
}

export async function fetchSiteBundle(editionId: string | number) {
  try {
    const id = toEntityId(editionId)
    return await serverApiGet<SiteBundleView>(
      `/site/editions/${id}/site-bundle`,
      { revalidate: 30, tags: [`edition:${id}`, `site-bundle:${id}`] },
    )
  } catch {
    return null
  }
}

export async function tournamentPageMetadata(
  tournamentId: string,
  lng: string,
  extras?: { titleSuffix?: string; pathSuffix?: string; description?: string },
): Promise<Metadata> {
  const [card, language] = await Promise.all([
    fetchSiteTournament(toEntityId(tournamentId)),
    tournamentLanguage(tournamentId, lng),
  ])
  const name = String(card?.name ?? "Tournament")
  const title = extras?.titleSuffix ? `${extras.titleSuffix} · ${name}` : name
  const description =
    extras?.description
    ?? (typeof card?.description === "string" && card.description
      ? card.description
      : `Public tournament ${name}`)
  const pathSuffix = extras?.pathSuffix ?? ""
  const pathWithoutLng = `/tournaments/${tournamentId}${pathSuffix}`
  const image = pickImage(card?.cover, card?.coverUrl, card?.banner, card?.icon)
  const icon = pickImage(card?.favicon, card?.icon, card?.logoUrl)
  return publicPageMetadata({
    lng: language.lng,
    singleLocale: language.fixed,
    pathWithoutLng,
    title,
    description,
    image,
    icon,
  })
}

export async function editionPageMetadata(
  tournamentId: string,
  editionId: string,
  lng: string,
  extras?: {
    titleSuffix?: string
    pathSuffix?: string
    description?: string
    /** Absolute document title (skips “· edition name” suffix). */
    title?: string
    keywords?: string[]
  },
): Promise<Metadata> {
  const [edition, tournament, language] = await Promise.all([
    fetchSiteEdition(toEntityId(editionId)),
    fetchSiteTournament(toEntityId(tournamentId)),
    tournamentLanguage(tournamentId, lng),
  ])
  const name = String(edition?.name ?? "Edition")
  const title =
    extras?.title ??
    (extras?.titleSuffix ? `${extras.titleSuffix} · ${name}` : name)
  const description = extras?.description ?? `Public portal for ${name}`
  const pathSuffix = extras?.pathSuffix ?? ""
  const pathWithoutLng = `/tournaments/${tournamentId}/editions/${editionId}${pathSuffix}`
  const brand =
    edition?.brand && typeof edition.brand === "object"
      ? (edition.brand as Record<string, unknown>)
      : {}
  const image = pickImage(
    brand.cover,
    brand.coverUrl,
    brand.banner,
    brand.icon,
    tournament?.cover,
    tournament?.coverUrl,
    tournament?.banner,
    tournament?.icon,
  )
  const icon = pickImage(
    brand.favicon,
    brand.icon,
    tournament?.favicon,
    tournament?.icon,
    tournament?.logoUrl,
  )
  return publicPageMetadata({
    lng: language.lng,
    singleLocale: language.fixed,
    pathWithoutLng,
    title,
    description,
    image,
    icon,
    keywords: extras?.keywords,
  })
}

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "OsuTourney",
    url: absoluteUrl("/"),
    logo: absoluteUrl("/brand/icon-512.png"),
    description: "Tournament platform for osu! — portals, brackets, lobbies, and staff tools.",
  }
}

export function webSiteJsonLd(lng: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "OsuTourney",
    url: absoluteUrl(`/${lng}`),
    inLanguage: lng,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: absoluteUrl(`/${lng}/tournaments?q={search_term_string}`),
      },
      "query-input": "required name=search_term_string",
    },
  }
}

export function sportsEventJsonLd(input: {
  name: string
  description?: string
  url: string
  image?: string | null
  startDate?: string | null
  endDate?: string | null
  locationName?: string
}) {
  return {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: input.name,
    description: input.description,
    url: absoluteUrl(input.url),
    image: input.image ? absoluteUrl(input.image) : absoluteUrl(DEFAULT_OG_IMAGE),
    startDate: input.startDate || undefined,
    endDate: input.endDate || undefined,
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
    location: {
      "@type": "VirtualLocation",
      url: absoluteUrl(input.url),
      name: input.locationName ?? "osu!",
    },
    organizer: {
      "@type": "Organization",
      name: "OsuTourney",
      url: absoluteUrl("/"),
    },
  }
}

export function breadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  }
}

export function itemListJsonLd(input: {
  name: string
  description?: string
  items: Array<{ name: string; path: string }>
}) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: input.name,
    description: input.description,
    numberOfItems: input.items.length,
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: absoluteUrl(item.path),
    })),
  }
}
