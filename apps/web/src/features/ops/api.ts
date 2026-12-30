import type { OpsPerksView, PerkInput, PerkView } from '@osutourney/contracts/licensing'
import { toEntityId } from "@/lib/public-id"
import type {
  JobRunView,
  OpsDirectoryView,
  OpsMeView,
  OpsMemberView,
  OpsOverviewView,
  OpsPaymentView,
  OpsLicenseView,
  OpsTournamentView,
  OpsUserView,
  PlatformRequestView,
  StagingGrantView,
} from '@osutourney/contracts/read-views';
import type {
  ClientTokenDto,
  CreateClientTokenDto,
  CreatedClientTokenDto,
} from '@osutourney/contracts/client-tokens';
import type {
  SiteTemplateDto,
  SiteTemplateKey,
  SiteTemplateSummaryDto,
} from '@osutourney/contracts/site-templates';
import { apiGet, apiSend } from "@/lib/api"

/** List endpoints answer with a page when asked for one. */
type Paged<T> = { items: T[] }

export async function getOpsMe() {
  return apiGet<OpsMeView>("/ops/me")
}

export async function getOpsOverview() {
  return apiGet<OpsOverviewView>("/ops/overview")
}

export async function opsDirectory(q = "", params?: Record<string, string>) {
  const qs = new URLSearchParams({ q, ...(params ?? {}) })
  return apiGet<OpsDirectoryView>(`/ops/directory?${qs}`)
}

export async function listOpsTournaments(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<OpsTournamentView[] | Paged<OpsTournamentView>>(`/ops/tournaments${qs}`)
}

export async function listOpsLicenses(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<OpsLicenseView[] | Paged<OpsLicenseView>>(`/ops/licenses${qs}`)
}

export async function grantLicenseCredits(body: { tournament_id: number; editions: number }) {
  return apiSend<{ credits: number }>("/dashboard/billing/ops/grant", "POST", body)
}

export const getOpsPerks = () => apiGet<OpsPerksView>("/dashboard/billing/ops/perks")

export const createPerk = (body: PerkInput) =>
  apiSend<PerkView>("/dashboard/billing/ops/perks", "POST", body)

export const setPerkActive = (id: number, active: boolean) =>
  apiSend<PerkView>(`/dashboard/billing/ops/perks/${id}`, "PATCH", { active })

export const deletePerk = (id: number) =>
  apiSend<{ ok: true }>(`/dashboard/billing/ops/perks/${id}`, "DELETE")

export const addSupporter = (body: { tournament_id: number; note: string }) =>
  apiSend<{ ok: true }>("/dashboard/billing/ops/supporters", "POST", body)

export const removeSupporter = (tournamentId: number) =>
  apiSend<{ ok: true }>(`/dashboard/billing/ops/supporters/${tournamentId}`, "DELETE")

export async function listOpsPayments(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<OpsPaymentView[] | Paged<OpsPaymentView>>(`/ops/payments${qs}`)
}

export async function listOpsUsers(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<OpsUserView[] | Paged<OpsUserView>>(`/ops/users${qs}`)
}

export async function listOpsMembers(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<OpsMemberView[] | Paged<OpsMemberView>>(`/ops/members${qs}`)
}

export async function createOpsMember(body: { user_id: string; role: string }) {
  return apiSend("/ops/members", "POST", { ...body, user_id: toEntityId(body.user_id) })
}

export async function patchOpsMember(
  id: string,
  body: { role?: string; active?: boolean; permissions?: unknown },
) {
  return apiSend(`/ops/members/${id}`, "PATCH", body)
}

export async function deleteOpsMember(id: number) {
  return apiSend(`/ops/members/${id}`, "DELETE")
}

export async function listOpsRequests(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<PlatformRequestView[] | Paged<PlatformRequestView>>(`/ops/requests${qs}`)
}

export async function getOpsRequest(request_id: string) {
  return apiGet<PlatformRequestView>(`/ops/requests/${request_id}`)
}

export async function approveOpsRequest(
  request_id: string,
  resolution?: Record<string, unknown>,
) {
  return apiSend(`/ops/requests/${request_id}/approve`, "POST", {
    resolution: resolution ?? { decision: "approved" },
  })
}

export async function rejectOpsRequest(
  request_id: string,
  resolution?: Record<string, unknown>,
) {
  return apiSend(`/ops/requests/${request_id}/reject`, "POST", {
    resolution: resolution ?? { decision: "rejected" },
  })
}

export async function listStagingAccess(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<StagingGrantView[] | Paged<StagingGrantView>>(`/ops/staging-access${qs}`)
}

export async function grantStagingAccess(body: unknown) {
  return apiSend("/ops/staging-access/allow", "POST", body)
}

export async function denyStagingAccess(body: unknown) {
  return apiSend("/ops/staging-access/deny", "POST", body)
}

export async function listFailedJobs(params?: {
  status?: string
  jobName?: string
  limit?: number
  page?: number
  q?: string
}) {
  const qs = new URLSearchParams()
  if (params?.status) qs.set("status", params.status)
  if (params?.jobName) qs.set("jobName", params.jobName)
  if (params?.limit != null) qs.set("limit", String(params.limit))
  if (params?.page != null) qs.set("page", String(params.page))
  if (params?.q) qs.set("q", params.q)
  const suffix = qs.toString() ? `?${qs}` : ""
  return apiGet<JobRunView[] | Paged<JobRunView>>(`/dashboard/ops/job-runs${suffix}`)
}

export async function listClientTokens() {
  return apiGet<ClientTokenDto[]>("/ops/client-tokens")
}

export async function createClientToken(body: CreateClientTokenDto) {
  return apiSend<CreatedClientTokenDto>("/ops/client-tokens", "POST", body)
}

export async function revokeClientToken(id: string) {
  return apiSend<ClientTokenDto>(`/ops/client-tokens/${id}`, "DELETE")
}

export async function listSiteTemplates() {
  return apiGet<SiteTemplateSummaryDto[]>("/ops/site-templates")
}

export async function saveSiteTemplate(key: SiteTemplateKey, source: string) {
  return apiSend<SiteTemplateDto>(`/ops/site-templates/${key}`, "PUT", { source })
}

export async function restoreSiteTemplate(key: SiteTemplateKey) {
  return apiSend<SiteTemplateDto>(`/ops/site-templates/${key}`, "DELETE")
}
