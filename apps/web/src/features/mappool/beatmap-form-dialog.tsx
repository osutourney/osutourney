"use client"

import {
  Button,
  ChipToggles,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  DEFAULT_SLOT_PREFIX_COLORS,
  PropGrid,
  PropSwitch,
  SLOT_PREFIXES,
  Section,
  Toolbar,
  slotPrefixOf,
  sortBySlot,
} from "@osutourney/ui"
import { canPlayBeatmap, modMultipliersSchema, withFmRules, type FmRules, type FmRulesSource } from "@osutourney/contracts"
import { useEffect, useMemo, useState, type FormEvent } from "react"
import { IconSearch } from "@tabler/icons-react"
import { AudioPlayer } from "@/components/audio-player/audio-player"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { addBeatmap, lookupOsuBeatmap, patchBeatmap } from "@/features/mappool/api"
import { modValueTokens, parseModValues } from "@/lib/mod-values"
import { VariantChips } from "@/features/mappool/fm-rules-form-fields"
import {
  FmRulesInheritEditor,
  fmRulesDraftFrom,
  fmRulesFromDraft,
  type FmRulesDraft,
} from "@/features/mappool/fm-rules-inherit"
import { asRecord } from "@/lib/format-record"
import { beatmapPreviewUrl, parseOsuBeatmapId, type OsuBeatmapLookup } from "@/lib/osu-beatmap"
import "./beatmap-form-dialog.css"

const CUSTOM_MOD_SLOTS = new Set(["SP", "HP"])
const KNOWN_MODS = ["EZ", "HD", "HT", "DT", "NC", "HR", "FL", "SO"] as const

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

const NUMERIC_META = [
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

const LINK_META = ["coverUrl", "songUrl", "downloadLink", "downloadDirectLink"] as const

type NumericKey = (typeof NUMERIC_META)[number][0]
type LinkKey = (typeof LINK_META)[number]

type RankingMetricOption = "" | "score" | "accuracy" | "combo" | "score_v2"

type BeatmapFormValues = {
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

const EMPTY_VALUES: BeatmapFormValues = {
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

function valuesFromBeatmap(row: Record<string, unknown>): BeatmapFormValues {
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
function valuesFromLookup(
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
function metadataFromValues(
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

type SectionKey = "identity" | "stats" | "links" | "freemod"
const CLOSED_SECTIONS: Record<SectionKey, boolean> = { identity: false, stats: false, links: false, freemod: false }

type FieldErrors = Partial<Record<"slot" | "osuBeatmapId" | "mods" | "modMultipliers" | LinkKey | NumericKey, string>>

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

/** What the form gives to `save`: a map with its data, wherever it is kept. */
export type BeatmapFormResult = {
  osuBeatmapId: number
  slot: string
  title: string
  artist: string
  difficulty: string
  mapper: string
  mods: string[]
  metadata: Record<string, unknown>
}

/**
 * Add / edit a beatmap in a dialog. Aside: osu! id lookup (Enter fetches) and preview.
 * Main: slot, metric, mods and draft switches; metadata, stats, links and Free Mod rules are
 * folded (the lookup fills them) and open on their own when they hold an error.
 * With `save` the map goes there instead of a mappool (Team sheets), and what only concerns a
 * tournament (mandatory, draft switches, Free Mod rules, public note) is left out.
 */
export function BeatmapFormDialog({
  mode,
  open,
  onOpenChange,
  mappoolId = "",
  save,
  beatmap,
  initialSlot,
  nextIndex = 0,
  inheritedFmRules,
  slotColors,
  gamemode,
  onSaved,
}: {
  mode: "create" | "edit"
  open: boolean
  onOpenChange: (open: boolean) => void
  mappoolId?: string
  save?: (map: BeatmapFormResult) => Promise<void>
  beatmap?: Record<string, unknown> | null
  /** Slot offered for a new beatmap. */
  initialSlot?: string
  /** Index for new beatmaps (create). */
  nextIndex?: number
  /** Effective Free Mod rules from the mappool / edition, shown while this beatmap inherits. */
  inheritedFmRules?: { rules: FmRules | undefined; source: FmRulesSource }
  /** Edition slot-color map; prefixes become available slot options. */
  slotColors?: Record<string, string> | null
  /** Mode of the edition: maps that cannot be played in it are refused. */
  gamemode?: unknown
  onSaved?: () => void | Promise<void>
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [values, setValues] = useState<BeatmapFormValues>(EMPTY_VALUES)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [sections, setSections] = useState<Record<SectionKey, boolean>>(CLOSED_SECTIONS)
  const openSection = (key: SectionKey) => setSections((prev) => ({ ...prev, [key]: true }))
  const toggleSection = (key: SectionKey) => (open: boolean) => setSections((prev) => ({ ...prev, [key]: open }))
  const [fmDraft, setFmDraft] = useState<FmRulesDraft>(() => fmRulesDraftFrom(undefined))
  const [saving, setSaving] = useState(false)
  const [lookingUp, setLookingUp] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setLookupError(null)
    setLookingUp(false)
    setSections({ ...CLOSED_SECTIONS, freemod: fmRulesDraftFrom(beatmap?.metadata).mode === "custom" && mode === "edit" })
    setFmDraft(fmRulesDraftFrom(mode === "edit" ? beatmap?.metadata : undefined))
    setValues(mode === "edit" && beatmap ? valuesFromBeatmap(beatmap) : { ...EMPTY_VALUES, slot: initialSlot || "NM1" })
  }, [open, mode, beatmap, initialSlot])

  const patch = (next: Partial<BeatmapFormValues>) =>
    setValues((prev) => ({ ...prev, ...next }))

  /** Archived flow: explicit Fetch button fills the whole form before saving. */
  const lookupOsu = async () => {
    const id = parseOsuBeatmapId(values.osuBeatmapId)
    if (!id) {
      setErrors((prev) => ({ ...prev, osuBeatmapId: t("dashboard:mappools.osuIdInvalid") }))
      return
    }
    setLookingUp(true)
    setLookupError(null)
    try {
      const found = await lookupOsuBeatmap(id)
      if (!canPlayBeatmap(found.mode, gamemode)) {
        setErrors((prev) => ({ ...prev, osuBeatmapId: t("dashboard:mappools.wrongGamemode") }))
        return
      }
      setValues((prev) => valuesFromLookup(found, prev))
      setErrors((prev) => {
        const next = { ...prev }
        delete next.osuBeatmapId
        return next
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      setLookupError(`${t("dashboard:mappools.lookupFailed")}: ${detail}`)
    } finally {
      setLookingUp(false)
    }
  }

  const slotOptions = useMemo(() => beatmapSlotOptions(values.slot, slotColors), [values.slot, slotColors])
  const needsMods = CUSTOM_MOD_SLOTS.has(slotPrefixOf(values.slot))
  const previewUrl = beatmapPreviewUrl(
    values.songUrl.trim() || null,
    values.beatmapSetId.trim() || null,
  )

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const nextErrors: FieldErrors = {}
    const osuId = Number(parseOsuBeatmapId(values.osuBeatmapId))
    if (!osuId) {
      nextErrors.osuBeatmapId = t("dashboard:mappools.osuIdInvalid")
    }
    if (!values.slot) nextErrors.slot = t("dashboard:mappools.slotRequired")
    if (needsMods && values.mods.length === 0) {
      nextErrors.mods = t("dashboard:mappools.modsRequired")
    }
    if (!parseModValues(values.modMultipliers)) {
      nextErrors.modMultipliers = t("dashboard:mappools.modMultipliersInvalid")
    }
    for (const key of LINK_META) {
      const value = values[key].trim()
      if (value && !isHttpUrl(value)) nextErrors[key] = t("dashboard:mappools.urlInvalid")
    }
    for (const [key] of NUMERIC_META) {
      const value = values[key].trim()
      if (value && !Number.isFinite(Number(value))) {
        nextErrors[key] = t("dashboard:mappools.numberInvalid")
      }
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      const keys = Object.keys(nextErrors)
      // Open the folded block that holds the error so it is visible.
      if (keys.some((key) => LINK_META.includes(key as LinkKey))) openSection("links")
      if (keys.some((key) => NUMERIC_META.some(([n]) => n === key))) openSection("stats")
      return
    }

    const fm = fmRulesFromDraft(fmDraft)
    if (!fm.ok) {
      openSection("freemod")
      notify.error(t("dashboard:mappools.fmInvalid"))
      return
    }

    setSaving(true)
    try {
      const existingMeta = mode === "edit" ? (asRecord(beatmap?.metadata) ?? {}) : {}
      const metadata = withFmRules(metadataFromValues(values, existingMeta), fm.fmRules)
      const text = (value: string) => value.trim()

      if (save) {
        // Nobody fills the gaps later, as the API does for a mappool.
        const full = text(values.title) ? values : valuesFromLookup(await lookupOsuBeatmap(String(osuId)), values)
        await save({
          osuBeatmapId: osuId,
          slot: full.slot,
          title: text(full.title),
          artist: text(full.artist),
          difficulty: text(full.difficulty),
          mapper: text(full.mapper),
          mods: needsMods ? full.mods : [],
          metadata: metadataFromValues(full, existingMeta),
        })
        notify.success(t(mode === "create" ? "dashboard:mappools.beatmapAdded" : "dashboard:mappools.beatmapSaved"))
      } else if (mode === "create") {
        await addBeatmap(mappoolId, {
          mappool_id: Number(mappoolId),
          osuBeatmapId: osuId,
          slot: values.slot,
          index: nextIndex,
          // Empty text lets the API fill title / artist / difficulty / mapper from osu!.
          title: text(values.title) || undefined,
          artist: text(values.artist) || undefined,
          difficulty: text(values.difficulty) || undefined,
          mapper: text(values.mapper) || undefined,
          unbannable: values.unbannable,
          unprotectable: values.unprotectable,
          mods: needsMods ? values.mods : [],
          metadata,
        })
        notify.success(t("dashboard:mappools.beatmapAdded"))
      } else {
        if (!beatmap?.id) return
        const before = valuesFromBeatmap(beatmap)
        const modsChanged =
          needsMods !== CUSTOM_MOD_SLOTS.has(slotPrefixOf(before.slot)) ||
          values.mods.join(",") !== before.mods.join(",")
        const body: Record<string, unknown> = {
          slot: values.slot,
          title: text(values.title) || null,
          artist: text(values.artist) || null,
          difficulty: text(values.difficulty) || null,
          mapper: text(values.mapper) || null,
          unbannable: values.unbannable,
          unprotectable: values.unprotectable,
          metadata,
        }
        // Only send these when changed: the API re-resolves osu! data (SR) for them.
        if (osuId !== Number(before.osuBeatmapId)) body.osuBeatmapId = osuId
        if (modsChanged) body.mods = needsMods ? values.mods : []
        await patchBeatmap(String(beatmap.id), body)
        notify.success(t("dashboard:mappools.beatmapSaved"))
      }
      onOpenChange(false)
      await onSaved?.()
    } catch (e) {
      notify.error(e)
    } finally {
      setSaving(false)
    }
  }

  const textField = (
    key: keyof BeatmapFormValues & (LinkKey | NumericKey | "title" | "artist" | "difficulty" | "mapper" | "beatmapSetId"),
    label: string,
    extra?: { inputMode?: "decimal" | "numeric" | "url"; placeholder?: string },
  ) => {
    const error = (errors as Record<string, string | undefined>)[key]
    return (
      <FormField key={key} label={label} invalid={Boolean(error)}>
        <Input
          id={`beatmap-form-${key}`}
          aria-label={label}
          value={values[key]}
          inputMode={extra?.inputMode}
          placeholder={extra?.placeholder}
          aria-invalid={Boolean(error)}
          onChange={(e) => patch({ [key]: e.target.value } as Partial<BeatmapFormValues>)}
        />
        {error ? <FieldError>{error}</FieldError> : null}
      </FormField>
    )
  }

  const cover = values.coverUrl.trim()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>
            {mode === "create"
              ? t("dashboard:mappools.addBeatmap")
              : t("dashboard:mappools.editBeatmap")}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? t("dashboard:mappools.addBeatmapHint")
              : t("dashboard:mappools.editBeatmapHint")}
          </DialogDescription>
        </DialogHeader>
        <form noValidate className="beatmap-form" onSubmit={(e) => void submit(e)}>
          <div className="beatmap-form__grid">
            <aside className="beatmap-form__aside">
              <FormField
                label={t("dashboard:mappools.lookup")}
                description={t("dashboard:mappools.lookupHint")}
                invalid={Boolean(errors.osuBeatmapId || lookupError)}
              >
                <div className="beatmap-form__lookup">
                  <Input
                    id="beatmap-form-osu-id"
                    aria-label={t("dashboard:mappools.lookup")}
                    value={values.osuBeatmapId}
                    autoFocus={mode === "create"}
                    placeholder={t("dashboard:mappools.beatmapIdPlaceholder")}
                    aria-invalid={Boolean(errors.osuBeatmapId || lookupError)}
                    onChange={(e) => {
                      patch({ osuBeatmapId: e.target.value })
                      setLookupError(null)
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return
                      event.preventDefault()
                      void lookupOsu()
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={lookingUp || saving}
                    onClick={() => lookupOsu()}
                  >
                    <IconSearch className="icon icon--sm" />
                    {lookingUp
                      ? t("dashboard:mappools.fetching")
                      : t("dashboard:mappools.fetch")}
                  </Button>
                </div>
                {errors.osuBeatmapId ? (
                  <FieldError>{errors.osuBeatmapId}</FieldError>
                ) : lookupError ? (
                  <FieldError>{lookupError}</FieldError>
                ) : null}
              </FormField>
              <div className="beatmap-form__preview">
                {cover ? (
                  <img src={cover} alt="" className="beatmap-form__cover" loading="lazy" />
                ) : (
                  <div className="beatmap-form__cover beatmap-form__cover--empty">
                    {t("dashboard:mappools.noCover")}
                  </div>
                )}
                <AudioPlayer url={previewUrl} />
                <div className="beatmap-form__preview-meta">
                  <span className="beatmap-form__preview-title">
                    {values.title || t("dashboard:mappools.previewTitle")}
                  </span>
                  <span className="beatmap-form__preview-sub">{values.artist || "—"}</span>
                </div>
              </div>
            </aside>

            <div className="beatmap-form__main">
              <PropGrid columns={2}>
                <FormField
                  label={t("dashboard:mappools.fieldSlot")}
                  description={t("dashboard:mappools.fieldSlotHint")}
                  invalid={Boolean(errors.slot)}
                >
                  <EntitySelect
                    value={values.slot}
                    options={slotOptions}
                    placeholder={t("dashboard:mappools.slotSearchPlaceholder")}
                    onValueChange={(next) => patch({ slot: next ?? "NM1" })}
                  />
                  {errors.slot ? <FieldError>{errors.slot}</FieldError> : null}
                </FormField>
                <FormField
                  label={t("dashboard:mappools.fieldRankingMetric")}
                  description={t("dashboard:mappools.fieldRankingMetricHint")}
                  optionsHelp={[
                    {
                      label: t("dashboard:mappools.rankingMetricInherit"),
                      description: t("dashboard:mappools.rankingMetricHelp.inherit"),
                    },
                    { label: "Score", description: t("dashboard:edition.winConditionHelp.score") },
                    { label: "ScoreV2", description: t("dashboard:edition.winConditionHelp.score_v2") },
                    { label: "Accuracy", description: t("dashboard:edition.winConditionHelp.accuracy") },
                    { label: "Combo", description: t("dashboard:edition.winConditionHelp.combo") },
                  ]}
                >
                  <EntitySelect
                    value={values.rankingMetric || null}
                    options={[
                      { value: "score", label: "Score" },
                      { value: "score_v2", label: "ScoreV2" },
                      { value: "accuracy", label: "Accuracy" },
                      { value: "combo", label: "Combo" },
                    ]}
                    placeholder={t("dashboard:mappools.rankingMetricInherit")}
                    onValueChange={(next) =>
                      patch({
                        rankingMetric: (
                          next === "score"
                          || next === "score_v2"
                          || next === "accuracy"
                          || next === "combo"
                        ) ? next : "",
                      })
                    }
                  />
                </FormField>
                {needsMods ? (
                  <FormField
                    className="prop-field--span-full"
                    label={t("dashboard:mappools.fieldMods")}
                    description={t("dashboard:mappools.modsHint")}
                    invalid={Boolean(errors.mods)}
                  >
                    <ChipToggles
                      aria-label={t("dashboard:mappools.fieldMods")}
                      value={values.mods}
                      onValueChange={(mods) => patch({ mods })}
                      options={KNOWN_MODS.map((mod) => ({ value: mod, label: mod }))}
                    />
                    {errors.mods ? <FieldError>{errors.mods}</FieldError> : null}
                  </FormField>
                ) : null}
                {save ? null : (
                  <PropSwitch
                    label={t("dashboard:mappools.fieldMandatory")}
                    checked={values.mandatory}
                    onCheckedChange={(mandatory) => patch({ mandatory })}
                  />
                )}
                <PropSwitch
                  label={t("dashboard:mappools.fieldEnableFreeMod")}
                  hint={t("dashboard:mappools.fieldEnableFreeModHint")}
                  checked={values.enableFreeMod}
                  onCheckedChange={(enableFreeMod) => patch({ enableFreeMod })}
                />
                {save ? null : (
                  <>
                    <PropSwitch
                      label={t("dashboard:mappools.fieldUnbannable")}
                      hint={t("dashboard:mappools.fieldDraftLocksHint")}
                      checked={values.unbannable}
                      onCheckedChange={(unbannable) => patch({ unbannable })}
                    />
                    <PropSwitch
                      label={t("dashboard:mappools.fieldUnprotectable")}
                      hint={t("dashboard:mappools.fieldDraftLocksHint")}
                      checked={values.unprotectable}
                      onCheckedChange={(unprotectable) => patch({ unprotectable })}
                    />
                    <FormField
                      className="prop-field--span-full"
                      label={t("dashboard:mappools.fieldComment")}
                      description={t("dashboard:mappools.fieldCommentHint")}
                    >
                      <Input
                        value={values.comment}
                        aria-label={t("dashboard:mappools.fieldComment")}
                        onChange={(event) => patch({ comment: event.target.value })}
                        placeholder={t("dashboard:mappools.fieldCommentPlaceholder")}
                      />
                    </FormField>
                    <FormField
                      className="prop-field--span-full"
                      label={t("dashboard:mappools.fieldModMultipliers")}
                      description={t("dashboard:mappools.fieldModMultipliersHint")}
                      invalid={Boolean(errors.modMultipliers)}
                    >
                      <VariantChips
                        variants={values.modMultipliers}
                        onChange={(modMultipliers) => patch({ modMultipliers })}
                        labels={{ variantsPlaceholder: "EZ=1.8, EZHD=1.9", addVariant: t("dashboard:mappools.fmRuleAddVariant") }}
                      />
                      {errors.modMultipliers ? <FieldError>{errors.modMultipliers}</FieldError> : null}
                    </FormField>
                  </>
                )}
              </PropGrid>

              <Section
                flat
                collapsible
                title={t("dashboard:mappools.tabIdentity")}
                hint={t("dashboard:mappools.metadataHint")}
                open={sections.identity}
                onOpenChange={toggleSection("identity")}
              >
                <PropGrid columns={2}>
                  {textField("title", t("dashboard:mappools.fieldTitle"))}
                  {textField("artist", t("dashboard:mappools.fieldArtist"))}
                  {textField("difficulty", t("dashboard:mappools.fieldDifficulty"))}
                  {textField("mapper", t("dashboard:mappools.fieldMapper"))}
                  {textField("beatmapSetId", t("dashboard:mappools.fieldSetId"), { inputMode: "numeric" })}
                </PropGrid>
              </Section>

              <Section
                flat
                collapsible
                title={t("dashboard:mappools.tabStats")}
                hint={t("dashboard:mappools.statsHint")}
                open={sections.stats}
                onOpenChange={toggleSection("stats")}
              >
                <PropGrid columns={4}>
                  {textField("starRating", t("dashboard:mappools.fieldStarRating"), { inputMode: "decimal" })}
                  {textField("bpm", "BPM", { inputMode: "decimal" })}
                  {textField("duration", t("dashboard:mappools.fieldDuration"), { inputMode: "numeric" })}
                  {textField("maxCombo", t("dashboard:mappools.fieldMaxCombo"), { inputMode: "numeric" })}
                  {textField("cs", "CS", { inputMode: "decimal" })}
                  {textField("ar", "AR", { inputMode: "decimal" })}
                  {textField("od", "OD", { inputMode: "decimal" })}
                  {textField("hp", "HP", { inputMode: "decimal" })}
                  {textField("circles", t("dashboard:mappools.fieldCircles"), { inputMode: "numeric" })}
                  {textField("sliders", t("dashboard:mappools.fieldSliders"), { inputMode: "numeric" })}
                </PropGrid>
              </Section>

              <Section
                flat
                collapsible
                title={t("dashboard:mappools.tabLinks")}
                open={sections.links}
                onOpenChange={toggleSection("links")}
              >
                <PropGrid columns={2}>
                  {textField("coverUrl", t("dashboard:mappools.fieldCover"), {
                    inputMode: "url",
                    placeholder: "https://",
                  })}
                  {textField("songUrl", t("dashboard:mappools.fieldSong"), {
                    inputMode: "url",
                    placeholder: "https://",
                  })}
                  {textField("downloadLink", t("dashboard:mappools.fieldDownload"), {
                    inputMode: "url",
                    placeholder: "https://",
                  })}
                  {textField("downloadDirectLink", t("dashboard:mappools.fieldDownloadDirect"), {
                    inputMode: "url",
                    placeholder: "https://",
                  })}
                </PropGrid>
              </Section>

              {save ? null : (
                <Section
                  flat
                  collapsible
                  title={t("dashboard:mappools.tabFreeMod")}
                  open={sections.freemod}
                  onOpenChange={toggleSection("freemod")}
                >
                  <FmRulesInheritEditor draft={fmDraft} onChange={setFmDraft} inherited={inheritedFmRules} />
                </Section>
              )}
            </div>
          </div>
          <Toolbar className="beatmap-form__actions">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              {t("dashboard:common.cancel")}
            </Button>
            <Button type="submit" loading={saving}>
              {saving
                ? t("dashboard:common.loading")
                : mode === "create"
                  ? t("dashboard:common.add")
                  : t("dashboard:common.save")}
            </Button>
          </Toolbar>
        </form>
      </DialogContent>
    </Dialog>
  )
}
