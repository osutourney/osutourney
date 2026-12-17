import type { MetadataRoute } from "next"
import { locales } from "@osutourney/i18n"
import { env } from "@/lib/env"
import { serverApiGet, serverApiSend } from "@/lib/server-api"

const STATIC_PATHS = [
  "",
  "/tournaments",
  "/commands",
  "/docs",
  "/referee",
  "/pricing",
  "/contributors",
  "/terms",
  "/privacy",
  "/cookies",
  "/refunds",
  "/license",
] as const

// Edition URLs are driven by portal pages (canonical href per page), not a fixed module list.

type SearchHit = { id?: string; updatedAt?: string; [key: string]: unknown }

type PortalPage = {
  slug?: string
  published?: boolean
  systemKey?: string | null
}

async function searchTournamentsPage(page: number, limit: number) {
  return serverApiSend<{ items?: SearchHit[]; meta?: { total?: number; page?: number; limit?: number } }>(
    "/site/tournaments/search",
    "POST",
    { page, limit },
    { revalidate: 3600 },
  )
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = env.NEXT_PUBLIC_APP_URL
  const now = new Date()

  const staticEntries: MetadataRoute.Sitemap = locales.flatMap((lng) =>
    STATIC_PATHS.map((path) => ({
      url: `${base}/${lng}${path}`,
      lastModified: now,
      changeFrequency:
        path === "" || path === "/tournaments" || path === "/commands"
          ? "daily"
          : "monthly",
      priority:
        path === ""
          ? 1
          : path === "/tournaments"
            ? 0.9
            : path === "/commands"
              ? 0.8
              : 0.5,
    })),
  )

  const dynamic: MetadataRoute.Sitemap = []
  const limit = 80
  let page = 1
  let total = Infinity
  const seenTournamentIds = new Set<string>()

  try {
    while (page * limit <= 400 && (page - 1) * limit < total) {
      const search = await searchTournamentsPage(page, limit)
      const tournaments = Array.isArray(search?.items) ? search.items : []
      total = Number(search?.meta?.total ?? tournaments.length)
      if (!tournaments.length) break

      for (const card of tournaments) {
        const tournamentId = String(card.id ?? "")
        if (!tournamentId || seenTournamentIds.has(tournamentId)) continue
        seenTournamentIds.add(tournamentId)
        const lastMod = card.updatedAt ? new Date(String(card.updatedAt)) : now

        for (const lng of locales) {
          dynamic.push({
            url: `${base}/${lng}/tournaments/${tournamentId}`,
            lastModified: lastMod,
            changeFrequency: "daily",
            priority: 0.8,
          })
        }

        try {
          const editions = await serverApiGet<SearchHit[]>(
            `/site/editions?tournamentId=${encodeURIComponent(tournamentId)}`,
            { revalidate: 3600 },
          )
          for (const edition of Array.isArray(editions) ? editions : []) {
            const editionId = String(edition.id ?? "")
            if (!editionId) continue
            const editionMod = edition.updatedAt
              ? new Date(String(edition.updatedAt))
              : lastMod
            try {
              const viewer = await serverApiGet<{
                portal?: { pages?: PortalPage[] }
              }>(`/site/editions/${editionId}`, { revalidate: 3600 })
              const pages = viewer?.portal?.pages ?? []
              const seen = new Set<string>()
              for (const lng of locales) {
                const root = `${base}/${lng}/tournaments/${tournamentId}/editions/${editionId}`
                if (!seen.has(root)) {
                  seen.add(root)
                  dynamic.push({
                    url: root,
                    lastModified: editionMod,
                    changeFrequency: "daily",
                    priority: 0.75,
                  })
                }
              }
              for (const portalPage of pages) {
                if (!portalPage?.published || !portalPage.slug) continue
                if (
                  portalPage.systemKey === "match_detail" ||
                  portalPage.systemKey === "team_detail" ||
                  portalPage.systemKey === "player_detail" ||
                  portalPage.systemKey === "mappool_detail"
                ) {
                  continue
                }
                for (const lng of locales) {
                  const root = `${base}/${lng}/tournaments/${tournamentId}/editions/${editionId}`
                  let path = root
                  const key = portalPage.systemKey
                  if (key && key !== "home") {
                    const segment = key.replace(/_/g, "-")
                    if (
                      [
                        "staff",
                        "teams",
                        "schedule",
                        "mappools",
                        "rounds",
                        "players",
                        "standings",
                        "brackets",
                        "groups",
                        "stats",
                        "matches",
                        "lobbies",
                        "register",
                        "screening",
                      ].includes(segment)
                    ) {
                      path = `${root}/${segment}`
                    } else if (key === "free_agents") {
                      path = `${root}/free-agents`
                    } else {
                      path = `${root}/pages/${encodeURIComponent(portalPage.slug)}`
                    }
                  } else if (portalPage.slug !== "home") {
                    path = `${root}/pages/${encodeURIComponent(portalPage.slug)}`
                  }
                  if (seen.has(path)) continue
                  seen.add(path)
                  dynamic.push({
                    url: path,
                    lastModified: editionMod,
                    changeFrequency: "weekly",
                    priority: key === "home" ? 0.75 : 0.55,
                  })
                }
              }
            } catch {
              /* skip portal slugs */
            }
          }
        } catch {
          /* skip editions for this tournament */
        }
      }

      page += 1
      if (tournaments.length < limit) break
    }
  } catch {
    /* public search unavailable — static sitemap only */
  }

  return [...staticEntries, ...dynamic]
}
