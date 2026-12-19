import { apiSend } from "@/lib/api"

export type CatalogResource =
  | "tournaments"
  | "editions"
  | "divisions"
  | "teams"
  | "players"
  | "users"
  | "staff-members"
  | "rounds"
  | "mappools"
  | "beatmaps"
  | "brackets"
  | "lobbies"
  | "matches"
  | "reveals"
  | "schedule-requests"

export type CatalogItem = {
  id: string
  label?: string
  name?: string
  [key: string]: unknown
}

export async function searchCatalog(
  resource: CatalogResource,
  query: string,
  limit = 20,
): Promise<CatalogItem[]> {
  const result = await apiSend<{ items?: CatalogItem[] } | CatalogItem[]>(
    `/catalogs/${resource}/search`,
    "POST",
    { q: query, limit },
  )
  if (Array.isArray(result)) return result
  return result.items ?? []
}
