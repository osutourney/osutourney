"use client"

import { withFmRules } from "@osutourney/contracts/fm-rules-inheritance"
import { computeQualifierTopN } from "@osutourney/contracts/qualifier-advancement"
import { readRosterRules } from "@osutourney/contracts/roster-rules"
import { normalizeEnabledRoundCodes } from "@osutourney/contracts/round-templates"
import { NumberStepper } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { broadcastPatchFrom } from "@/components/broadcast-templates-fields"
import { useNotify } from "@/components/notify/toast"
import { listEditionDivisions } from "@/features/divisions/api"
import { patchEdition, patchEditionMatchRules } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { fmRulesDraftFrom, fmRulesFromDraft } from "@/features/fm-rules/fm-rules-inherit"
import { sameDraft } from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import {
  applyRuleExtras,
  bestOfFromFirstTo,
  coerceRollOutcome,
  firstToFromSeries,
  rollOutcomesForDraft,
  type RuleExtras,
} from "@/lib/rule-extras"
import {
  groupBypassFrom,
  type TopNLine,
  draftFrom,
  type Draft,
  defaultDraft,
  type Row,
  TIMER_KEYS,
  advancementWithoutTopN,
  type TimerKey,
  WARMUP_TIMERS,
} from "./rules-tab-helpers"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

export function useRulesTab({
  edition,
  editionId,
}: { edition: Row; editionId: string }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const editionSettings = edition.settings
  const divisionsQuery = useQuery({
    queryKey: ["dash-edition-divisions", editionId],
    queryFn: () => listEditionDivisions(editionId),
  })
  const bypass = groupBypassFrom(editionSettings)
  const topNLines: TopNLine[] = (divisionsQuery.data ?? []).flatMap((division): TopNLine[] => {
    const settings = asRecord(division.settings) ?? {}
    const codes = normalizeEnabledRoundCodes(settings.enabledRoundCodes)
    if (!codes.includes("qualifiers")) return []
    const id = String(division.id)
    const name = String(division.name ?? "")
    const result = computeQualifierTopN({
      enabledCodes: codes,
      groupTeams: typeof settings.groupTeams === "number" ? settings.groupTeams : null,
      capacity: typeof division.capacity === "number" ? division.capacity : null,
      groupBypass: bypass,
    })
    if (!result) return [{ id, name, missing: true, text: t("dashboard:rules.topNMissing") }]
    const key = result.nextStage === "groups" ? "dashboard:rules.topNGroups" : "dashboard:rules.topNBracket"
    return [{
      id,
      name,
      missing: false,
      text: t(key, {
        teams: String(result.nextStageTeams),
        bypass: String(result.bypassTeams),
        total: String(result.topN),
      }),
    }]
  })
  const { match_rules, matchRules } = readStoredEditionSettings(editionSettings)
  const stored = asRecord(match_rules ?? matchRules) ?? {}

  // `stored` is derived from `editionSettings`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const baseDraft = useMemo(() => draftFrom(stored), [editionSettings])
  const baseFm = useMemo(() => fmRulesDraftFrom(editionSettings), [editionSettings])
  const [draft, setDraft] = useState<Draft>(baseDraft)
  const [fm, setFm] = useState(baseFm)
  useEffect(() => setDraft(baseDraft), [baseDraft])
  useEffect(() => setFm(baseFm), [baseFm])
  const dirty = !sameDraft(draft, baseDraft) || !sameDraft(fm, baseFm)
  const discard = () => {
    setDraft(baseDraft)
    setFm(baseFm)
  }

  const resetToDefaults = () => {
    setDraft(defaultDraft())
    setFm(fmRulesDraftFrom(null))
  }

  const patch = (partial: Partial<Draft>) => setDraft((current) => ({ ...current, ...partial }))
  const patchExtras = (extras: RuleExtras) => patch({ extras })
  const num = (value: string) => (value.trim() === "" ? undefined : Number(value))
  const bansCount = num(draft.bans) ?? 0
  const protectsCount = num(draft.protects) ?? 0
  const setDraftCounts = (partial: Partial<Pick<Draft, "bans" | "protects">>) => {
    setDraft((current) => {
      const next = { ...current, ...partial }
      const allowed = rollOutcomesForDraft(
        Number(next.bans) || 0,
        Number(next.protects) || 0,
      )
      return {
        ...next,
        extras: {
          ...next.extras,
          rollOutcome: coerceRollOutcome(next.extras.rollOutcome, allowed),
        },
      }
    })
  }

  const save = useMutation({
    mutationFn: async () => {
      const fmResult = fmRulesFromDraft(fm)
      if (!fmResult.ok) throw new Error(t("dashboard:mappools.fmInvalid"))
      // Free Mod rules live in the edition settings; the match-rules PATCH merges on the server, so it goes last.
      await patchEdition(editionId, { settings: withFmRules(editionSettings, fmResult.fmRules) })
      const extra = applyRuleExtras(stored, draft.extras)
      const payload: Row = { ...stored }
      delete payload.rollRules
      delete payload.rollOutcome
      delete payload.broadcast
      const timers: Row = { ...extra.timers }
      for (const key of TIMER_KEYS) {
        const value = num(draft.timers[key])
        if (value !== undefined && Number.isFinite(value)) timers[key] = value
      }
      const qualCloseSec = num(draft.timers.qualCloseSec)
      const teamSize = Number(edition.teamSize ?? edition.team_size) || 1
      const broadcast = broadcastPatchFrom(draft.broadcast)
      await patchEditionMatchRules(editionId, {
        ...payload,
        format: draft.format,
        // Keep lobby cupo aligned with General → team size (source of truth).
        playersPerSide: teamSize,
        lineupMode: draft.lineupMode,
        maxAbortsPerMap: num(draft.maxAborts) ?? 2,
        timeoutsPerTeam: num(draft.timeoutsPerTeam) ?? 1,
        optionalTb: draft.optionalTb,
        warmups: extra.warmups,
        ...(num(draft.qualPoolRuns) ? { qualPoolRuns: num(draft.qualPoolRuns) } : {}),
        ...(qualCloseSec !== undefined ? { qualCloseSec } : {}),
        draft: {
          ...(asRecord(stored.draft) ?? {}),
          preset: "classic",
          ...(num(draft.bestOf)
            ? (() => {
                const firstTo = firstToFromSeries(undefined, num(draft.bestOf))
                return { firstTo, bestOf: bestOfFromFirstTo(firstTo) }
              })()
            : {}),
          ...(num(draft.bans) !== undefined ? { bansPerTeam: num(draft.bans) } : {}),
          ...(num(draft.protects) !== undefined ? { protectsPerTeam: num(draft.protects) } : {}),
          ...extra.draft,
        },
        mp: extra.mp,
        ...(extra.rollOutcome ? { rollOutcome: extra.rollOutcome } : {}),
        timers,
        ...(broadcast ? { broadcast } : {}),
        // Qualifiers always advance by seed ranking (top N) — no staff-pick mode.
        // topN is computed from each division's structure, so any stored value is dropped.
        advancement: { ...advancementWithoutTopN(stored.advancement), type: "top_n" },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:rules.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (error) => notify.error(error),
  })

  const timerInput = (key: TimerKey) => (
    <FormField
      key={key}
      label={t(`dashboard:rules.timer.${key}`)}
      description={t(`dashboard:rules.timerHint.${key}`)}
    >
      <NumberStepper
        min={0}
        step={10}
        unit="s"
        aria-label={t(`dashboard:rules.timer.${key}`)}
        value={draft.timers[key]}
        disabled={!draft.extras.warmups && WARMUP_TIMERS.includes(key)}
        onChange={(value) => patch({ timers: { ...draft.timers, [key]: value } })}
      />
    </FormField>
  )

  const fmEnabled = fm.mode === "custom"
  const teamSize = Number(edition.teamSize ?? edition.team_size) || 1
  const tiers = (readRosterRules(editionSettings)?.tiers ?? []).map((tier) => tier.name)
  const bestOf = Math.max(1, Number(draft.bestOf) || 1)

  return {
    t,
    topNLines,
    draft,
    fm,
    setFm,
    dirty,
    discard,
    resetToDefaults,
    patch,
    patchExtras,
    bansCount,
    protectsCount,
    setDraftCounts,
    save,
    timerInput,
    fmEnabled,
    teamSize,
    tiers,
    bestOf,
  }
}
