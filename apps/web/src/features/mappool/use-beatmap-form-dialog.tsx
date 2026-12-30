"use client"

import { FieldError, Input, slotPrefixOf } from "@osutourney/ui"
import { canPlayBeatmap } from "@osutourney/contracts/beatmap-stats"
import { withFmRules, type FmRulesSource } from "@osutourney/contracts/fm-rules-inheritance"
import { type FmRules } from "@osutourney/contracts/mod-score"
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react"
import { FormField } from "@/components/form-field"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { withSlotTakeover } from "@/features/mappool/slot-takeover"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { addBeatmap, lookupOsuBeatmap, patchBeatmap } from "@/features/mappool/api"
import { parseModValues } from "@/lib/mod-values"
import { fmRulesDraftFrom, fmRulesFromDraft, type FmRulesDraft } from "@/features/fm-rules/fm-rules-inherit"
import { asRecord } from "@/lib/format-record"
import { beatmapPreviewUrl, parseOsuBeatmapId } from "@/lib/osu-beatmap"
import {
  CUSTOM_MOD_SLOTS,
  beatmapSlotOptions,
  NUMERIC_META,
  LINK_META,
  type NumericKey,
  type LinkKey,
  type BeatmapFormValues,
  EMPTY_VALUES,
  valuesFromBeatmap,
  valuesFromLookup,
  metadataFromValues,
} from "./beatmap-form-values"
import {
  type FieldErrors,
  type SectionKey,
  CLOSED_SECTIONS,
  isHttpUrl,
  type BeatmapFormResult,
} from "./beatmap-form-dialog-helpers"

export function useBeatmapFormDialog({
  mode,
  open,
  onOpenChange,
  mappoolId = "",
  save,
  beatmap,
  initialSlot,
  nextIndex = 0,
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
  const feedback = useFeedback()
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
        const added = await withSlotTakeover(feedback, t, (takeover) => addBeatmap(mappoolId, {
          ...takeover,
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
        }))
        if (!added) return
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

  return {
    t,
    values,
    errors,
    sections,
    toggleSection,
    fmDraft,
    setFmDraft,
    saving,
    lookingUp,
    lookupError,
    setLookupError,
    patch,
    lookupOsu,
    slotOptions,
    needsMods,
    previewUrl,
    submit,
    textField,
    cover,
  }
}
