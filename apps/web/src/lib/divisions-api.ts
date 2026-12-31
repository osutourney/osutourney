import { toEntityId, toEntityIdOrUndefined } from "@/lib/public-id"
import type { DivisionPoolEntryView, DivisionRecommendationView } from '@osutourney/contracts/read-views';
import type { DivisionListItemView } from '@osutourney/contracts/entity-views';
import { apiGet, apiSend } from "@/lib/api"

export type DivisionPoolType = "player" | "team"
export type DivisionAssignmentMode = "auto" | "manual" | "force"

export function listEditionDivisions(editionId: string) {
  return apiGet<DivisionListItemView[]>(`/dashboard/editions/${editionId}/divisions`)
}

export function createEditionDivision(editionId: string, body: Record<string, unknown>) {
  return apiSend<Record<string, unknown>>("/dashboard/divisions", "POST", {
    ...body,
    edition_id: toEntityId(editionId),
  })
}

export function patchEditionDivision(divisionId: string, body: Record<string, unknown>) {
  return apiSend<Record<string, unknown>>(`/dashboard/divisions/${divisionId}`, "PATCH", body)
}

export function deleteEditionDivision(divisionId: string) {
  return apiSend<Record<string, unknown>>(`/dashboard/divisions/${divisionId}`, "DELETE")
}

export function getDivisionPool(
  editionId: string,
  options?: { type?: DivisionPoolType; unassignedOnly?: boolean } & Record<string, string | boolean | undefined>,
) {
  const qs = new URLSearchParams()
  qs.set("edition_id", editionId)
  if (options?.type) qs.set("type", options.type)
  qs.set("unassignedOnly", String(options?.unassignedOnly ?? true))
  for (const [key, value] of Object.entries(options ?? {})) {
    if (key === "type" || key === "unassignedOnly" || value == null || value === false) continue
    qs.set(key, String(value))
  }
  return apiGet<DivisionPoolEntryView[]>(`/dashboard/divisions/pool?${qs}`)
}

export function getDivisionRecommendations(editionId: string, type?: DivisionPoolType) {
  const qs = new URLSearchParams()
  qs.set("edition_id", editionId)
  if (type) qs.set("type", type)
  return apiGet<DivisionRecommendationView[]>(`/dashboard/divisions/recommendations?${qs}`)
}

export function previewAutoAssignment(editionId: string, type?: DivisionPoolType) {
  return apiSend<Record<string, unknown>>("/dashboard/divisions/preview", "POST", {
    edition_id: toEntityId(editionId),
    ...(type ? { type } : {}),
  })
}

export function autoAssignDivisions(editionId: string, type?: DivisionPoolType) {
  return apiSend<Record<string, unknown>>("/dashboard/divisions/auto", "POST", {
    edition_id: toEntityId(editionId),
    ...(type ? { type } : {}),
  })
}

export function assignDivisions(
  editionId: string,
  targets: Array<{ type: DivisionPoolType; id: string; division_id: string | null; reason?: string }>,
  mode: DivisionAssignmentMode,
) {
  return apiSend<Record<string, unknown>>("/dashboard/divisions/assign", "POST", {
    edition_id: toEntityId(editionId),
    targets: targets.map((target) => ({
      ...target,
      id: toEntityId(target.id),
      division_id: target.division_id ? toEntityId(target.division_id) : null,
    })),
    mode,
  })
}

export function finalizeDivisionAssignment(editionId: string, requireComplete = true) {
  return apiSend<Record<string, unknown>>("/dashboard/divisions/finalize", "POST", {
    edition_id: toEntityId(editionId),
    requireComplete,
  })
}

/** One-click: assign leftovers → active → start divisions. */
export function beginCompetition(
  editionId: string,
  options?: { startDivisions?: boolean; forceLeftovers?: boolean },
) {
  return apiSend<Record<string, unknown>>("/dashboard/divisions/begin-competition", "POST", {
    edition_id: toEntityId(editionId),
    ...(options?.startDivisions != null ? { startDivisions: options.startDivisions } : {}),
    ...(options?.forceLeftovers != null ? { forceLeftovers: options.forceLeftovers } : {}),
  })
}

export function startDivision(editionId: string, divisionId: string) {
  return apiSend<Record<string, unknown>>(`/dashboard/divisions/start/${divisionId}`, "POST", {
    edition_id: toEntityId(editionId),
  })
}

export function completeDivision(editionId: string, divisionId: string, winnerTeamId?: string) {
  return apiSend<Record<string, unknown>>(`/dashboard/divisions/complete/${divisionId}`, "POST", {
    edition_id: toEntityId(editionId),
    ...(winnerTeamId ? { winner_team_id: toEntityId(winnerTeamId) } : {}),
  })
}

export function confirmDivisionWinner(editionId: string, divisionId: string, winnerTeamId: string) {
  return apiSend<Record<string, unknown>>(`/dashboard/divisions/confirm-winner/${divisionId}`, "POST", {
    edition_id: toEntityId(editionId),
    winner_team_id: toEntityId(winnerTeamId),
    source: "bracket",
  })
}

export function setDivisionMode(editionId: string, multiDivision: boolean, keepDivisionId?: string) {
  return apiSend("/dashboard/divisions/mode", "POST", {
    edition_id: toEntityIdOrUndefined(editionId),
    multiDivision,
    ...(keepDivisionId ? { keep_division_id: toEntityIdOrUndefined(keepDivisionId) } : {}),
  })
}
