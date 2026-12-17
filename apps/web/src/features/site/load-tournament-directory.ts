import { apiSend } from "@/lib/api"
import { serverApiSend } from "@/lib/server-api"
import type { Paginated, TournamentCard } from "@/features/site/api"

type SearchRow = { id?: string; [key: string]: unknown }

function asCardList(raw: unknown): TournamentCard[] {
  return Array.isArray(raw) ? (raw as TournamentCard[]) : []
}

export type DirectorySearchFilters = {
  teamSize?: string
  country?: string
  timezone?: string
  gamemode?: string
  rank?: string
}

/** Enrich public tournament search with featured-edition card payloads (banner, ranks, metrics). */
export async function loadTournamentDirectoryCards(
  name = "",
  page = 1,
  limit = 24,
  mode: "server" | "client" = "client",
  filters: DirectorySearchFilters = {},
): Promise<Paginated<TournamentCard>> {
  const send =
    mode === "server"
      ? <T,>(path: string, method: string, body?: unknown) =>
          serverApiSend<T>(path, method, body, { revalidate: 60 })
      : <T,>(path: string, method: string, body?: unknown) =>
          apiSend<T>(path, method, body)

  const search = await send<Paginated<SearchRow>>("/site/tournaments/search", "POST", {
    name: name.trim() || undefined,
    page,
    limit,
    teamSize: filters.teamSize || undefined,
    country: filters.country || undefined,
    timezone: filters.timezone || undefined,
    gamemode: filters.gamemode || undefined,
    rank: filters.rank || undefined,
  })

  const ids = (search.items ?? [])
    .map((row) => String(row.id ?? ""))
    .filter(Boolean)

  const meta = search.meta ?? { page, limit, total: 0 }

  if (ids.length === 0) {
    return { items: [], meta }
  }

  const cards: TournamentCard[] = []
  try {
    // `/site/tournament-cards` accepts at most 80 ids per request.
    for (let index = 0; index < ids.length; index += 80) {
      cards.push(
        ...asCardList(
          await send<TournamentCard[]>("/site/tournament-cards", "POST", {
            tournament_ids: ids.slice(index, index + 80),
          }),
        ),
      )
    }
  } catch {
    // Enrichment failed — show nothing rather than draft-only search stubs.
    return { items: [], meta: { ...meta, total: 0 } }
  }

  // Keep search order; drop tournaments without a non-draft featured edition card.
  const byTournament = new Map(
    cards.map((card) => [String(card.tournament_id ?? card.id ?? ""), card]),
  )
  const ordered = ids
    .map((id) => byTournament.get(id))
    .filter((card): card is TournamentCard => Boolean(card))

  return {
    items: ordered,
    meta: {
      ...meta,
      total: meta.total ?? ordered.length,
    },
  }
}
