import type {
  ClientTokenDto,
  CreateClientTokenDto,
  CreatedClientTokenDto,
  SiteTemplateDto,
  SiteTemplateKey,
  SiteTemplateSummaryDto,
} from "@osutourney/contracts"
import { apiGet, apiSend } from "@/lib/api"

export async function getOpsMe() {
  return apiGet<Record<string, unknown>>("/ops/me")
}

export async function getOpsOverview() {
  return apiGet<Record<string, unknown>>("/ops/overview")
}

export async function opsDirectory(q = "", params?: Record<string, string>) {
  const qs = new URLSearchParams({ q, ...(params ?? {}) })
  return apiGet<{
    tournaments?: unknown[]
    editions?: unknown[]
    users?: unknown[]
    meta?: Record<string, { page: number; limit: number; total: number; pages: number }>
  }>(`/ops/directory?${qs}`)
}

export async function listOpsTournaments(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/ops/tournaments${qs}`)
}

export async function listOpsServers(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/ops/servers${qs}`)
}

export async function listOpsPayments(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/ops/payments${qs}`)
}

export async function listOpsUsers(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/ops/users${qs}`)
}

export async function listOpsMembers(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/ops/members${qs}`)
}

export async function createOpsMember(body: { user_id: string; role: string }) {
  return apiSend("/ops/members", "POST", body)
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
  return apiGet<unknown>(`/ops/requests${qs}`)
}

export async function getOpsRequest(request_id: string) {
  return apiGet<Record<string, unknown>>(`/ops/requests/${request_id}`)
}

export async function approveOpsRequest(
  request_id: string,
  body: { reviewed_by: string; resolution?: Record<string, unknown> },
) {
  return apiSend(`/ops/requests/${request_id}/approve`, "POST", {
    reviewed_by: body.reviewed_by,
    resolution: body.resolution ?? { decision: "approved" },
  })
}

export async function rejectOpsRequest(
  request_id: string,
  body: { reviewed_by: string; resolution?: Record<string, unknown> },
) {
  return apiSend(`/ops/requests/${request_id}/reject`, "POST", {
    reviewed_by: body.reviewed_by,
    resolution: body.resolution ?? { decision: "rejected" },
  })
}

export async function listStagingAccess(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet(`/ops/staging-access${qs}`)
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
  return apiGet(`/dashboard/ops/job-runs${suffix}`)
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
