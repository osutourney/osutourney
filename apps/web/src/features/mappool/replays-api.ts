import type { ReplayView } from '@osutourney/contracts/features';
import { apiGet, apiSend, request } from "@/lib/api"

const base = (mappoolId: string) => `/mappools/${mappoolId}/replays`

export const listReplays = (mappoolId: string, osuBeatmapId: number) =>
  apiGet<ReplayView[]>(`${base(mappoolId)}?osuBeatmapId=${osuBeatmapId}`)

export function uploadReplay(mappoolId: string, osuBeatmapId: number, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<ReplayView>(`${base(mappoolId)}?osuBeatmapId=${osuBeatmapId}`, { method: "POST", body: form })
}

export const deleteReplay = (mappoolId: string, id: number) => apiSend(`${base(mappoolId)}/${id}`, "DELETE")
