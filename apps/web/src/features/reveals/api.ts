import { apiGet, apiSend } from "@/lib/api"

export async function searchReveals(body: unknown) {
  return apiSend<unknown>("/dashboard/reveals/search", "POST", body)
}

export async function listReveals(edition_id: string) {
  return apiGet<unknown[]>(`/reveals?edition_id=${encodeURIComponent(edition_id)}`)
}

export async function getReveal(reveal_id: string) {
  return apiGet<Record<string, unknown>>(`/reveals/${reveal_id}`)
}

export async function createReveal(body: unknown) {
  return apiSend("/reveals", "POST", body)
}

export async function patchReveal(reveal_id: string, body: unknown) {
  return apiSend(`/reveals/${reveal_id}`, "PATCH", body)
}

export async function deleteReveal(reveal_id: string) {
  return apiSend(`/reveals/${reveal_id}`, "DELETE")
}

export async function publishReveal(reveal_id: string) {
  return apiSend(`/reveals/${reveal_id}/publish`, "POST", {})
}

export async function createPresentToken(reveal_id: string) {
  return apiSend<{ token?: string }>(`/reveals/${reveal_id}/present-token`, "POST", {})
}

export async function generateSlides(reveal_id: string, body?: unknown) {
  return apiSend(`/reveals/${reveal_id}/slides/generate`, "POST", body ?? {})
}

export async function generateSlideTemplate(reveal_id: string, template: string) {
  return apiSend(`/reveals/${reveal_id}/slides/generate-template`, "POST", { template })
}

export async function reorderSlides(reveal_id: string, ids: string[]) {
  return apiSend(`/reveals/${reveal_id}/slides/reorder`, "POST", { ids })
}

export async function patchSlide(reveal_id: string, slide_id: string, body: unknown) {
  return apiSend(`/reveals/${reveal_id}/slides/${slide_id}`, "PATCH", body)
}
