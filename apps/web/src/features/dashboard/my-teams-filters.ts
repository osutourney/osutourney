import type { MyTeamCard } from "@/features/dashboard/api"
import { isStandaloneWorkspace, type WorkspaceRow } from "@/lib/workspace-rows"

export type MyTeamFilterValues = {
  q: string
  tournament: string
  edition: string
  gamemode: string
  /** "" (all), "team" (edition teams) or "independent" (standalone workspaces). */
  kind?: string
}

export function filterMyTeams(rows: MyTeamCard[], filters: MyTeamFilterValues): MyTeamCard[] {
  const q = filters.q.trim().toLowerCase()
  if (filters.kind === "independent") return []
  return rows.filter((row) => {
    if (filters.tournament && String(row.tournament_id) !== filters.tournament) return false
    if (filters.edition && String(row.edition_id) !== filters.edition) return false
    if (filters.gamemode && row.gamemode !== filters.gamemode) return false
    if (!q) return true
    return `${row.name} ${row.tournament_name} ${row.edition_name}`
      .toLowerCase()
      .includes(q)
  })
}

/**
 * Standalone workspaces have no tournament, edition or game mode, so any of
 * those filters (or the "teams" kind) hides them; the search matches the name.
 */
export function filterIndependentWorkspaces(
  rows: WorkspaceRow[],
  filters: MyTeamFilterValues,
): WorkspaceRow[] {
  if (filters.kind === "team") return []
  if (filters.tournament || filters.edition || filters.gamemode) return []
  const q = filters.q.trim().toLowerCase()
  return rows.filter(
    (row) => isStandaloneWorkspace(row) && (!q || String(row.name ?? "").toLowerCase().includes(q)),
  )
}

export type MyTeamFilterOptions = {
  tournaments: { value: string; label: string }[]
  editions: { value: string; label: string }[]
  gamemodes: string[]
}

/** Choices present in the user's teams; editions narrow to the selected tournament. */
export function myTeamFilterOptions(
  rows: MyTeamCard[],
  selectedTournament: string,
): MyTeamFilterOptions {
  const tournaments = new Map<string, string>()
  const editions = new Map<string, string>()
  const gamemodes = new Set<string>()
  for (const row of rows) {
    tournaments.set(String(row.tournament_id), row.tournament_name)
    if (!selectedTournament || String(row.tournament_id) === selectedTournament) {
      editions.set(String(row.edition_id), row.edition_name)
    }
    if (row.gamemode) gamemodes.add(row.gamemode)
  }
  const entries = (map: Map<string, string>) =>
    [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
  return {
    tournaments: entries(tournaments),
    editions: entries(editions),
    gamemodes: [...gamemodes].sort(),
  }
}
