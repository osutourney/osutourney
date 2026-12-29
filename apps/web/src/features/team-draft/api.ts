import type {
  SaveTeamDraftDto,
  TeamDraftAction,
  TeamDraftCaptainDto,
  TeamDraftPickDto,
  TeamDraftSummary,
  TeamDraftView,
} from '@osutourney/contracts/team-draft';
import { apiGet, apiSend } from "@/lib/api"

/** `staff` reads and picks through the dashboard; everyone else through the public site. */
export type DraftScope = "staff" | "site"

const staffBase = (editionId: string) => `/dashboard/editions/${editionId}/drafts`
const readBase = (scope: DraftScope, editionId: string) =>
  scope === "staff" ? staffBase(editionId) : `/site/editions/${editionId}/drafts`

export function listTeamDrafts(scope: DraftScope, editionId: string) {
  return apiGet<TeamDraftSummary[]>(readBase(scope, editionId))
}

export function getTeamDraft(scope: DraftScope, editionId: string, draftId: number) {
  return apiGet<TeamDraftView>(`${readBase(scope, editionId)}/${draftId}`)
}

export function saveTeamDraft(editionId: string, draftId: number | null, body: SaveTeamDraftDto) {
  return draftId == null
    ? apiSend<TeamDraftView>(staffBase(editionId), "POST", body)
    : apiSend<TeamDraftView>(`${staffBase(editionId)}/${draftId}`, "PATCH", body)
}

export function deleteTeamDraft(editionId: string, draftId: number) {
  return apiSend<{ id: number }>(`${staffBase(editionId)}/${draftId}`, "DELETE")
}

export function runTeamDraftAction(editionId: string, draftId: number, action: TeamDraftAction) {
  return apiSend<{ draft: TeamDraftView; leftOut: string[] }>(`${staffBase(editionId)}/${draftId}/${action}`, "POST", {})
}

export function replaceTeamDraftCaptain(editionId: string, draftId: number, body: TeamDraftCaptainDto) {
  return apiSend<{ draft: TeamDraftView }>(`${staffBase(editionId)}/${draftId}/captain`, "POST", body)
}

export function pickTeamDraftPlayer(scope: DraftScope, editionId: string, draftId: number, body: TeamDraftPickDto) {
  const base = scope === "staff" ? staffBase(editionId) : `/user/editions/${editionId}/drafts`
  return apiSend<TeamDraftView>(`${base}/${draftId}/pick`, "POST", body)
}
