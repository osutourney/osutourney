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
  PropGrid,
  PropSwitch,
  Section,
  Toolbar,
} from "@osutourney/ui"
import { type FmRulesSource } from "@osutourney/contracts/fm-rules-inheritance"
import { type FmRules } from "@osutourney/contracts/mod-score"
import { IconSearch } from "@tabler/icons-react"
import { AudioPlayer } from "@/components/audio-player/audio-player"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { VariantChips } from "@/features/fm-rules/fm-rules-form-fields"
import { FmRulesInheritEditor } from "@/features/fm-rules/fm-rules-inherit"
import { KNOWN_MODS } from "./beatmap-form-values"
import { type BeatmapFormResult } from "./beatmap-form-dialog-helpers"
import { useBeatmapFormDialog } from "./use-beatmap-form-dialog"
import './beatmap-form-dialog.css';

export { type BeatmapFormResult } from "./beatmap-form-dialog-helpers"

export { prefixesFromSlotColors, beatmapSlotOptions } from './beatmap-form-values';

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
  const {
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
  } = useBeatmapFormDialog({ mode, open, onOpenChange, mappoolId, save, beatmap, initialSlot, nextIndex, inheritedFmRules, slotColors, gamemode, onSaved })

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
