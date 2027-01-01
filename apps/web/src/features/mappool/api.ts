import type { MapRating } from '@osutourney/contracts/community';
import type {
  BeatmapListItemView,
  MappoolDetailView,
  MappoolListItemView,
} from '@osutourney/contracts/entity-views';
import type { SuggestionView } from '@osutourney/contracts/features';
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

export async function setMappoolLinks(mappool_id: string, links: { showcaseUrls: string[]; streamUrls: string[] }) {
  return apiSend(`/mappools/${mappool_id}/links`, "PUT", links)
}

export async function setMappoolVisibility(mappool_id: string, published: boolean) {
  return apiSend(`/mappools/${mappool_id}/visibility`, "PATCH", { published })
}

export async function getPackLink(mappool_id: string) {
  return apiSend<{ url: string }>(`/mappools/${mappool_id}/pack-link`, "POST", {})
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

export async function deleteBeatmap(beatmap_id: string, reason?: string) {
  const qs = reason ? `?${new URLSearchParams({ reason })}` : ""
  return apiSend(`/mappools/beatmaps/${beatmap_id}${qs}`, "DELETE")
}

export async function listSuggestions(mappool_id: string) {
  return apiGet<SuggestionView[]>(`/mappools/${mappool_id}/suggestions`)
}

export async function getMapRatings(mappool_id: string) {
  return apiGet<Record<string, MapRating>>(`/mappools/${mappool_id}/map-ratings`)
}

export async function addSuggestion(mappool_id: string, body: unknown) {
  return apiSend(`/mappools/${mappool_id}/suggestions`, "POST", body)
}

export async function removeSuggestion(mappool_id: string, id: number) {
  return apiSend(`/mappools/${mappool_id}/suggestions/${id}`, "DELETE")
}

export async function selectSuggestion(mappool_id: string, id: number, body: unknown) {
  return apiSend(`/mappools/${mappool_id}/suggestions/${id}/select`, "POST", body)
}

/** `{ fmRules: null }` makes the mappool inherit the edition rules again. */
export async function patchMappoolFmRules(mappool_id: string, body: unknown) {
  return apiSend(`/mappools/${mappool_id}/fm-rules`, "PATCH", body)
}

/** Custom cover upload (needs a licensed edition). */
export async function uploadMappoolCover(mappool_id: string, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<{ url: string; mappool: Record<string, unknown> }>(
    `/dashboard/mappools/${mappool_id}/cover`,
    { method: "POST", body: form },
  )
}
