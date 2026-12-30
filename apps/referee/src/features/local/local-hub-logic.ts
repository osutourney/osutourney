import type { RefereeMessageKey } from "../../lib/i18n"
import type {
  LocalBeatmap,
  LocalEditionBundle,
  LocalMatchFormat,
} from "../../lib/local/schema"
import type { OsuBeatmapLookup } from "../../lib/remote-api"
import type { PendingRemove } from "./local-hub-types"

export function formatMessageKey(format: LocalMatchFormat): RefereeMessageKey {
  if (format === "qualifier") return "localFormatQualifier"
  if (format === "play_all") return "localFormatPlayAll"
  return "localFormatTeamMatch"
}

export function pendingRemoveMessageKey(pending: PendingRemove): RefereeMessageKey {
  if (pending.kind === "beatmap") return "localRemoveBeatmapConfirm"
  if (pending.kind === "mappool") return "localRemoveMappoolConfirm"
  if (pending.kind === "team") return "localRemoveTeamConfirm"
  return "localRemovePlayerConfirm"
}

/** Preview of a stored beatmap, as if it had just been looked up. */
export function lookupFromBeatmap(bm: LocalBeatmap): OsuBeatmapLookup | null {
  const rawId = bm.osuBeatmapId
  if (rawId == null || rawId === "") return null
  const id = Number(rawId)
  if (!Number.isFinite(id)) return null
  return {
    id,
    beatmapSetId:
      bm.beatmapSetId != null && bm.beatmapSetId !== ""
        ? Number(bm.beatmapSetId)
        : null,
    title: bm.title,
    artist: bm.artist,
    difficulty: bm.version,
    mapper: bm.mapper,
    starRating: bm.sr,
    duration: bm.length,
    bpm: bm.bpm,
    cs: bm.cs,
    ar: bm.ar,
    od: bm.od,
    hp: bm.hp,
    maxCombo: bm.maxCombo,
    coverUrl: bm.coverUrl,
    songUrl: bm.songUrl,
  }
}

type BeatmapForm = {
  editingBeatmapId: string | null
  slot: string
  osuId: string
  tiebreaker: boolean
  lookup: OsuBeatmapLookup | null
}

/** What gets saved: a fresh lookup wins, otherwise the stored beatmap keeps its data. */
export function beatmapInput(form: BeatmapForm, existing: LocalBeatmap | undefined) {
  const { editingBeatmapId, slot, osuId, tiebreaker, lookup } = form
  return {
    id: editingBeatmapId ?? undefined,
    slot,
    osuBeatmapId:
      lookup?.id ?? (osuId.trim() || existing?.osuBeatmapId),
    beatmapSetId: lookup?.beatmapSetId ?? existing?.beatmapSetId,
    title: lookup?.title ?? existing?.title,
    artist: lookup?.artist ?? existing?.artist,
    version: lookup?.difficulty ?? existing?.version,
    mapper: lookup?.mapper ?? existing?.mapper,
    sr: lookup?.starRating ?? existing?.sr,
    bpm: lookup?.bpm ?? existing?.bpm,
    length: lookup?.duration ?? existing?.length,
    cs: lookup?.cs ?? existing?.cs,
    ar: lookup?.ar ?? existing?.ar,
    od: lookup?.od ?? existing?.od,
    hp: lookup?.hp ?? existing?.hp,
    maxCombo: lookup?.maxCombo ?? existing?.maxCombo,
    coverUrl: lookup?.coverUrl ?? existing?.coverUrl,
    songUrl: lookup?.songUrl ?? existing?.songUrl,
    tiebreaker: tiebreaker || undefined,
    unbannable: tiebreaker || undefined,
    unprotectable: tiebreaker || undefined,
  }
}

type MatchForm = {
  name: string
  format: LocalMatchFormat
  redTeamId: string
  blueTeamId: string
  mappoolId: string
}

/** Only a team match has sides; the other formats take every team of the edition. */
export function matchPayload(form: MatchForm, teams: LocalEditionBundle["teams"]) {
  const { name, format, redTeamId, blueTeamId, mappoolId } = form
  return {
    name: name.trim() || "Match",
    format,
    homeTeamId: format === "team_match" ? redTeamId : null,
    awayTeamId: format === "team_match" ? blueTeamId : null,
    teamIds:
      format === "team_match" ? [] : teams.map((team) => team.id),
    mappoolId,
  }
}
