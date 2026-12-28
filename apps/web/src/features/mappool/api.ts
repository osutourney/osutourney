import type { BeatmapListItemView, MappoolDetailView, MappoolListItemView } from "@osutourney/contracts"
import { apiGet, apiSend, request } from "@/lib/api"
import type { OsuBeatmapLookup } from "@/lib/osu-beatmap"

/** Fetch full osu! beatmap metadata before saving (staff-only proxy). */
/** List endpoints answer with a page when asked for one. */
type Paged<T> = { items: T[] }

export async function lookupOsuBeatmap(osuBeatmapId: string) {
  return apiGet<OsuBeatmapLookup>(`/mappools/osu/beatmaps/${encodeURIComponent(osuBeatmapId)}`)
}

export async function listMappools(edition_id: string, params?: Record<string, string>) {
  const qs = new URLSearchParams({ edition_id, ...(params ?? {}) })
  return apiGet<MappoolListItemView[] | Paged<MappoolListItemView>>(`/mappools?${qs}`)
}

export async function getMappool(mappool_id: string) {
  return apiGet<MappoolDetailView>(`/mappools/${mappool_id}`)
}

export async function listMappoolBeatmaps(mappool_id: string, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<BeatmapListItemView[] | Paged<BeatmapListItemView>>(`/mappools/${mappool_id}/beatmaps${qs}`)
}

export async function createMappool(body: unknown) {
  return apiSend<Record<string, unknown>>("/mappools", "POST", body)
}

export async function patchMappool(mappool_id: string, body: unknown) {
  return apiSend<Record<string, unknown>>(`/mappools/${mappool_id}`, "PATCH", body)
}

export async function deleteMappool(mappool_id: string) {
  return apiSend(`/mappools/${mappool_id}`, "DELETE")
}

export async function setMappoolVisibility(mappool_id: string, published: boolean) {
  return apiSend(`/mappools/${mappool_id}/visibility`, "PATCH", { published })
}

export async function generatePack(mappool_id: string) {
  return apiSend(`/mappools/${mappool_id}/generate-pack`, "POST", {})
}

export async function addBeatmap(mappool_id: string, body: unknown) {
  return apiSend(`/mappools/${mappool_id}/beatmaps`, "POST", body)
}

export async function patchBeatmap(beatmap_id: string, body: unknown) {
  return apiSend(`/mappools/beatmaps/${beatmap_id}`, "PATCH", body)
}

export async function deleteBeatmap(beatmap_id: string) {
  return apiSend(`/mappools/beatmaps/${beatmap_id}`, "DELETE")
}

/** `{ fmRules: null }` makes the mappool inherit the edition rules again. */
export async function patchMappoolFmRules(mappool_id: string, body: unknown) {
  return apiSend(`/mappools/${mappool_id}/fm-rules`, "PATCH", body)
}

/** Custom cover upload (donor-gated on the API). */
export async function uploadMappoolCover(mappool_id: string, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<{ url: string; mappool: Record<string, unknown> }>(
    `/dashboard/mappools/${mappool_id}/cover`,
    { method: "POST", body: form },
  )
}
