import type { Metadata } from "next"
import type { SitePageDto } from "@osutourney/contracts"
import { locales } from "@osutourney/i18n"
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
      languages: localeLanguages(input.pathWithoutLng),
    },
    robots: input.robots,
  }
}

export const noIndexRobots: Metadata["robots"] = {
  index: false,
  follow: false,
  googleBot: { index: false, follow: false },
}

export async function fetchSiteTournament(tournamentId: number) {
  try {
    const cards = await serverApiSend<Record<string, unknown>[]>(
      "/site/tournament-cards",
      "POST",
      { tournament_ids: [tournamentId], edition_ids: [] },
      { revalidate: 120 },
    )
    return (Array.isArray(cards) ? cards[0] : undefined) ?? null
  } catch {
    return null
  }
}

export async function fetchSiteEdition(editionId: string | number) {
  try {
    const id = toEntityId(editionId)
    return await serverApiGet<Record<string, unknown>>(`/site/editions/${id}`, {
      revalidate: 60,
      tags: [`edition:${id}`],
    })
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

/** Published BBCode pages of an edition (custom pages and view overrides). */
export async function fetchSiteEditionPages(editionId: string | number) {
  try {
    const id = toEntityId(editionId)
    return await serverApiGet<SitePageDto[]>(`/site/editions/${id}/pages`, {
      revalidate: 60,
      tags: [`edition:${id}`, `edition:${id}:pages`],
    })
  } catch {
    return []
  }
}

/** Published BBCode pages of a tournament hub. */
export async function fetchSiteTournamentPages(tournamentId: string | number) {
  try {
    const id = toEntityId(tournamentId)
    return await serverApiGet<SitePageDto[]>(`/site/tournaments/${id}/pages`, {
      revalidate: 60,
      tags: [`tournament:${id}`, `tournament:${id}:pages`],
    })
  } catch {
    return []
  }
}

export async function fetchSiteBundle(editionId: string | number) {
  try {
    const id = toEntityId(editionId)
    return await serverApiGet<Record<string, unknown>>(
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
  extras?: { titleSuffix?: string; pathSuffix?: string },
): Promise<Metadata> {
  const card = await fetchSiteTournament(toEntityId(tournamentId))
  const name = String(card?.name ?? "Tournament")
  const title = extras?.titleSuffix ? `${extras.titleSuffix} · ${name}` : name
  const description =
    typeof card?.description === "string" && card.description
      ? card.description
      : `Public tournament ${name}`
  const pathSuffix = extras?.pathSuffix ?? ""
  const pathWithoutLng = `/tournaments/${tournamentId}${pathSuffix}`
  const image = pickImage(card?.cover, card?.coverUrl, card?.banner, card?.icon)
  const icon = pickImage(card?.favicon, card?.icon, card?.logoUrl)
  return publicPageMetadata({
    lng,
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
  const [edition, tournament] = await Promise.all([
    fetchSiteEdition(toEntityId(editionId)),
    fetchSiteTournament(toEntityId(tournamentId)),
  ])
  const name = String(edition?.name ?? "Edition")
  const title =
    extras?.title ??
    (extras?.titleSuffix ? `${extras.titleSuffix} · ${name}` : name)
  const description =
    extras?.description ??
    (typeof edition?.description === "string" && edition.description
      ? edition.description
      : `Public portal for ${name}`)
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
    lng,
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
