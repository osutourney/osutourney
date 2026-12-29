import type { MetadataRoute } from "next"
import { locales } from "@osutourney/i18n"
import { resolveEditionModules } from '@osutourney/contracts/edition-modules';
import { readTournamentLanguage } from '@osutourney/contracts/tournament-language';
import { env } from "@/lib/env"
import { serverApiGet, serverApiSend } from "@/lib/server-api"
import { customPageItems, editionNavItems } from "@/lib/site-nav"
import { fetchSiteEdition, fetchSiteEditionPages, fetchSiteTournamentPages } from "@/lib/site-seo"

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

type SearchHit = { id?: string; updatedAt?: string; [key: string]: unknown }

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

        // A tournament with its own language is one page, not one per locale.
        const chosen = readTournamentLanguage(card.settings)
        const tournamentLocales = chosen ? [chosen] : locales
        for (const lng of tournamentLocales) {
          dynamic.push({
            url: `${base}/${lng}/tournaments/${tournamentId}`,
            lastModified: lastMod,
            changeFrequency: "daily",
            priority: 0.8,
          })
        }

        const tournamentPages = (await fetchSiteTournamentPages(tournamentId)) ?? []
        for (const lng of tournamentLocales) {
          for (const item of customPageItems(`${base}/${lng}/tournaments/${tournamentId}`, tournamentPages)) {
            dynamic.push({ url: item.href, lastModified: lastMod, changeFrequency: "weekly", priority: 0.55 })
          }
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
            const [viewer, sitePages] = await Promise.all([
              fetchSiteEdition(editionId),
              fetchSiteEditionPages(editionId),
            ])
            if (!viewer) continue
            // Same list as the edition nav: enabled sections and published pages.
            for (const lng of tournamentLocales) {
              const root = `${base}/${lng}/tournaments/${tournamentId}/editions/${editionId}`
              for (const item of editionNavItems(root, resolveEditionModules(viewer), sitePages ?? [])) {
                dynamic.push({
                  url: item.href,
                  lastModified: editionMod,
                  changeFrequency: item.href === root ? "daily" : "weekly",
                  priority: item.href === root ? 0.75 : 0.55,
                })
              }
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
