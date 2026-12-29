import { DEFAULT_SLOT_PREFIX_COLORS, SLOT_PREFIXES, sortBySlot } from '@osutourney/ui';
import { modMultipliersSchema } from '@osutourney/contracts/mod-score';
import { modValueTokens, parseModValues } from '@/lib/mod-values';
import { asRecord } from '@/lib/format-record';
import { type OsuBeatmapLookup } from '@/lib/osu-beatmap';
import './beatmap-form-dialog.css';

export const CUSTOM_MOD_SLOTS = new Set(["SP", "HP"])

export const KNOWN_MODS = ["EZ", "HD", "HT", "DT", "NC", "HR", "FL", "SO"] as const

/** Slots per prefix offered in the picker (the current slot is always kept). */
function slotCountFor(prefix: string): number {
  if (prefix === "TB") return 2
  if (["NM", "HD", "HR", "DT"].includes(prefix)) return 8
  return 4
}

/** Prefixes from slot colors (plus defaults); custom prefixes staff added become options. */
export function prefixesFromSlotColors(slotColors?: Record<string, string> | null): string[] {
  const known = new Set<string>(SLOT_PREFIXES)
  const custom = Object.keys({ ...DEFAULT_SLOT_PREFIX_COLORS, ...(slotColors ?? {}) })
    .map((key) => key.trim().toUpperCase())
    .filter((key) => key && !known.has(key))
    .sort()
  return [...SLOT_PREFIXES, ...custom]
}

export function beatmapSlotOptions(current?: string, slotColors?: Record<string, string> | null) {
  const slots = prefixesFromSlotColors(slotColors).flatMap((prefix) =>
    Array.from({ length: slotCountFor(prefix) }, (_, i) => `${prefix}${i + 1}`),
  )
  if (current && !slots.includes(current)) slots.push(current)
  return sortBySlot(slots, (slot) => slot).map((slot) => ({ value: slot, label: slot }))
}

export const NUMERIC_META = [
  ["cs", "CS"],
  ["hp", "HP"],
  ["od", "OD"],
  ["ar", "AR"],
  ["duration", "duration"],
  ["bpm", "BPM"],
  ["circles", "circles"],
  ["sliders", "sliders"],
  ["maxCombo", "maxCombo"],
  ["starRating", "starRating"],
] as const

export const LINK_META = ["coverUrl", "songUrl", "downloadLink", "downloadDirectLink"] as const

export type NumericKey = (typeof NUMERIC_META)[number][0]

export type LinkKey = (typeof LINK_META)[number]

type RankingMetricOption = "" | "score" | "accuracy" | "combo" | "score_v2"

export type BeatmapFormValues = {
  slot: string
  osuBeatmapId: string
  beatmapSetId: string
  title: string
  artist: string
  difficulty: string
  mapper: string
  mods: string[]
  mandatory: boolean
  rankingMetric: RankingMetricOption
  enableFreeMod: boolean
  /** Public note shown on the tournament site. */
  comment: string
  /** Drafts cannot ban this map. */
  unbannable: boolean
  /** Drafts cannot protect this map. */
  unprotectable: boolean
  /** Score multipliers of this map over the ones of the match, as `EZ=1.8`. */
  modMultipliers: string[]
} & Record<NumericKey, string> &
  Record<LinkKey, string>

export const EMPTY_VALUES: BeatmapFormValues = {
  slot: "NM1",
  osuBeatmapId: "",
  beatmapSetId: "",
  title: "",
  artist: "",
  difficulty: "",
  mapper: "",
  mods: [],
  mandatory: false,
  rankingMetric: "",
  enableFreeMod: false,
  comment: "",
  unbannable: false,
  unprotectable: false,
  modMultipliers: [],
  cs: "",
  hp: "",
  od: "",
  ar: "",
  duration: "",
  bpm: "",
  circles: "",
  sliders: "",
  maxCombo: "",
  starRating: "",
  coverUrl: "",
  songUrl: "",
  downloadLink: "",
  downloadDirectLink: "",
}

function str(value: unknown): string {
  return value == null ? "" : String(value)
}

export function valuesFromBeatmap(row: Record<string, unknown>): BeatmapFormValues {
  const meta = asRecord(row.metadata) ?? {}
  return {
    ...EMPTY_VALUES,
    slot: str(row.slot) || "NM1",
    osuBeatmapId: str(row.osuBeatmapId ?? row.osu_beatmap_id),
    beatmapSetId: str(meta.beatmapSetId),
    title: str(row.title),
    artist: str(row.artist),
    difficulty: str(row.difficulty),
    mapper: str(row.mapper),
    unbannable: row.unbannable === true,
    unprotectable: row.unprotectable === true,
    modMultipliers: modValueTokens(modMultipliersSchema.catch({}).parse(meta.modMultipliers)),
    mods: Array.isArray(row.mods) ? row.mods.map((mod) => String(mod).toUpperCase()) : [],
    mandatory: meta.mandatory === true,
    comment: str(meta.comment),
    rankingMetric: (
      meta.rankingMetric === "score"
      || meta.rankingMetric === "accuracy"
      || meta.rankingMetric === "combo"
      || meta.rankingMetric === "score_v2"
    ) ? meta.rankingMetric : "",
    enableFreeMod: meta.enableFreeMod === true || meta.freemod === true
      || String(row.slot ?? "").toUpperCase().startsWith("FM"),
    cs: str(meta.cs),
    hp: str(meta.hp),
    od: str(meta.od),
    ar: str(meta.ar),
    duration: str(meta.duration ?? meta.totalLength),
    bpm: str(meta.bpm),
    circles: str(meta.circles),
    sliders: str(meta.sliders),
    maxCombo: str(meta.maxCombo),
    starRating: str(meta.starRating ?? row.starRating ?? row.star_rating),
    coverUrl: str(meta.coverUrl),
    songUrl: str(meta.songUrl),
    downloadLink: str(meta.downloadLink),
    downloadDirectLink: str(meta.downloadDirectLink),
  }
}

const numberText = (value: unknown): string =>
  typeof value === "number" && Number.isFinite(value) ? String(value) : ""

/** Map the osu! lookup snapshot onto the form, keeping the user's slot/mods/mandatory choices. */
export function valuesFromLookup(
  lookup: OsuBeatmapLookup,
  current: BeatmapFormValues,
): BeatmapFormValues {
  return {
    ...current,
    osuBeatmapId: lookup.id ? String(lookup.id) : current.osuBeatmapId,
    beatmapSetId: str(lookup.beatmapSetId),
    title: str(lookup.title),
    artist: str(lookup.artist),
    difficulty: str(lookup.difficulty),
    mapper: str(lookup.mapper),
    cs: numberText(lookup.cs),
    hp: numberText(lookup.hp),
    od: numberText(lookup.od),
    ar: numberText(lookup.ar),
    duration: numberText(lookup.duration),
    bpm: numberText(lookup.bpm),
    circles: numberText(lookup.circles),
    sliders: numberText(lookup.sliders),
    maxCombo: numberText(lookup.maxCombo),
    starRating: numberText(lookup.starRating),
    coverUrl: str(lookup.coverUrl),
    songUrl: str(lookup.songUrl),
    downloadLink: str(lookup.downloadLink),
    downloadDirectLink: str(lookup.downloadDirectLink),
  }
}

/** Merge form values into existing metadata (keeps fmRules and unknown keys). */
export function metadataFromValues(
  values: BeatmapFormValues,
  existing: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...existing }
  const setText = (key: string, value: string) => {
    const trimmed = value.trim()
    if (trimmed) next[key] = trimmed
    else delete next[key]
  }
  const setNumber = (key: string, value: string) => {
    const trimmed = value.trim()
    if (trimmed && Number.isFinite(Number(trimmed))) next[key] = Number(trimmed)
    else delete next[key]
  }
  setText("beatmapSetId", values.beatmapSetId)
  for (const key of LINK_META) setText(key, values[key])
  for (const [key] of NUMERIC_META) setNumber(key, values[key])
  if (values.mandatory) next.mandatory = true
  else delete next.mandatory
  if (values.rankingMetric) next.rankingMetric = values.rankingMetric
  else delete next.rankingMetric
  if (values.enableFreeMod) next.enableFreeMod = true
  else delete next.enableFreeMod
  setText("comment", values.comment)
  if (values.modMultipliers.length) next.modMultipliers = parseModValues(values.modMultipliers) ?? {}
  else delete next.modMultipliers
  return next
}
