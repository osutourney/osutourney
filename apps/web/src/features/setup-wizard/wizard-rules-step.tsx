"use client"

import { computeQualifierTopN, type GroupBypassLike } from "@osutourney/contracts/qualifier-advancement"
import { normalizeEnabledRoundCodes } from "@osutourney/contracts/round-templates"
import {
  NumberStepper,
  PropGrid,
  PropSwitch,
  Segmented,
} from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { patchEditionMatchRules } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import { bestOfFromFirstTo, firstToFromSeries } from "@/lib/rule-extras"
import {
  type FormStepProps,
  type Row,
  DEFAULT_TIMERS,
  StepForm,
} from "./wizard-config-steps"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

/** Step 3: Match rules defaults. */
export function RulesStep({
  edition,
  editionId,
  divisions,
  onSaved,
  onStateChange,
}: FormStepProps & {
  edition: Row
  editionId: string
  divisions: readonly Row[]
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const editionSettings = readStoredEditionSettings(edition.settings)
  const stored = asRecord(editionSettings.match_rules ?? editionSettings.matchRules) ?? {}
  const storedDraft = asRecord(stored.draft) ?? {}

  const [format, setFormat] = useState("team_match")
  const [lineupMode, setLineupMode] = useState("strict")
  const [bestOf, setBestOf] = useState("9")
  const [bans, setBans] = useState("2")
  const [protects, setProtects] = useState("1")
  const [maxAborts, setMaxAborts] = useState("2")
  const [timeouts, setTimeouts] = useState("1")
  const [optionalTb, setOptionalTb] = useState(true)
  const [warmups, setWarmups] = useState(true)

  useEffect(() => {
    setFormat(String(stored.format ?? "team_match"))
    setLineupMode(String(stored.lineupMode ?? "strict"))
    setBestOf(String(bestOfFromFirstTo(firstToFromSeries(storedDraft.firstTo, storedDraft.bestOf, 5))))
    setBans(String(storedDraft.bansPerTeam ?? "2"))
    setProtects(String(storedDraft.protectsPerTeam ?? "1"))
    setMaxAborts(String(stored.maxAbortsPerMap ?? "2"))
    setTimeouts(String(stored.timeoutsPerTeam ?? "1"))
    setOptionalTb(stored.optionalTb !== false)
    setWarmups(stored.warmups !== false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edition.settings])

  const bypass = editionSettings.structure?.groupBypass as GroupBypassLike | undefined
  const qualSummary = useMemo(() => {
    return divisions.flatMap((div) => {
      const settings = asRecord(div.settings) ?? {}
      const codes = normalizeEnabledRoundCodes(settings.enabledRoundCodes)
      if (!codes.includes("qualifiers")) return []
      const res = computeQualifierTopN({
        enabledCodes: codes,
        groupTeams: typeof settings.groupTeams === "number" ? settings.groupTeams : null,
        capacity: typeof div.capacity === "number" ? div.capacity : null,
        groupBypass: bypass,
      })
      if (!res) return []
      return [{ id: String(div.id), name: String(div.name ?? ""), topN: res.topN }]
    })
  }, [divisions, bypass])

  const save = useMutation({
    mutationFn: () => {
      const firstTo = firstToFromSeries(undefined, Number(bestOf) || 5)
      const teamSize = Number(edition.teamSize ?? edition.team_size) || 1
      const storedTimers = asRecord(stored.timers) ?? {}
      const adv: Row = { ...(asRecord(stored.advancement) ?? {}) }
      delete adv.topN
      return patchEditionMatchRules(editionId, {
        ...stored,
        format,
        playersPerSide: teamSize,
        lineupMode,
        maxAbortsPerMap: Math.max(0, Number(maxAborts) || 0),
        timeoutsPerTeam: Math.max(0, Number(timeouts) || 0),
        optionalTb,
        warmups,
        draft: {
          ...storedDraft,
          preset: "classic",
          firstTo,
          bestOf: bestOfFromFirstTo(firstTo),
          bansPerTeam: Math.max(0, Number(bans) || 0),
          protectsPerTeam: Math.max(0, Number(protects) || 0),
        },
        timers: { ...DEFAULT_TIMERS, ...storedTimers },
        advancement: { ...adv, type: "top_n" },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:rules.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      onSaved()
    },
    onError: (error) => notify.error(error),
  })

  const bestOfCount = Math.max(1, Number(bestOf) || 1)

  return (
    <StepForm saving={save.isPending} canSubmit onSubmit={() => save.mutate()} onStateChange={onStateChange}>
      <PropGrid columns={2}>
        <FormField
          label={t("dashboard:rules.format")}
          description={t("dashboard:rules.formatHint")}
          optionsHelp={[
            { label: t("dashboard:rules.formatTeam"), description: t("dashboard:rules.formatHelp.team_match") },
            { label: t("dashboard:rules.formatQualifier"), description: t("dashboard:rules.formatHelp.qualifier") },
            { label: t("dashboard:rules.formatPlayAll"), description: t("dashboard:rules.formatHelp.play_all") },
          ]}
        >
          <Segmented
            aria-label={t("dashboard:rules.format")}
            value={format}
            onValueChange={setFormat}
            options={[
              { value: "team_match", label: t("dashboard:rules.formatTeam") },
              { value: "qualifier", label: t("dashboard:rules.formatQualifier") },
              { value: "play_all", label: t("dashboard:rules.formatPlayAll") },
            ]}
          />
        </FormField>
        <FormField
          label={t("dashboard:rules.lineupMode")}
          description={t("dashboard:rules.lineupModeHint")}
          optionsHelp={[
            { label: t("dashboard:rules.lineupStrict"), description: t("dashboard:rules.lineupHelp.strict") },
            { label: t("dashboard:rules.lineupFlexible"), description: t("dashboard:rules.lineupHelp.flexible") },
          ]}
        >
          <Segmented
            block
            aria-label={t("dashboard:rules.lineupMode")}
            value={lineupMode}
            onValueChange={setLineupMode}
            options={[
              { value: "strict", label: t("dashboard:rules.lineupStrict") },
              { value: "flexible", label: t("dashboard:rules.lineupFlexible") },
            ]}
          />
        </FormField>
      </PropGrid>
      <PropGrid columns={4}>
        <FormField
          label={t("dashboard:rules.bestOf")}
          description={t("dashboard:rules.bestOfHint")}
          note={t("dashboard:rules.seriesLengthHint", {
            bestOf: String(bestOfCount),
            firstTo: String(firstToFromSeries(undefined, bestOfCount)),
          })}
        >
          <NumberStepper min={1} max={25} step={2} aria-label={t("dashboard:rules.bestOf")} value={bestOf} onChange={setBestOf} />
        </FormField>
        <FormField label={t("dashboard:rules.bansPerTeam")} description={t("dashboard:rules.bansHint")}>
          <NumberStepper min={0} max={10} aria-label={t("dashboard:rules.bansPerTeam")} value={bans} onChange={setBans} />
        </FormField>
        <FormField label={t("dashboard:rules.protectsPerTeam")} description={t("dashboard:rules.protectsHint")}>
          <NumberStepper min={0} max={10} aria-label={t("dashboard:rules.protectsPerTeam")} value={protects} onChange={setProtects} />
        </FormField>
        <FormField label={t("dashboard:rules.maxAborts")} description={t("dashboard:rules.maxAbortsHint")}>
          <NumberStepper min={0} max={10} aria-label={t("dashboard:rules.maxAborts")} value={maxAborts} onChange={setMaxAborts} />
        </FormField>
        <FormField label={t("dashboard:rules.timeoutsPerTeam")} description={t("dashboard:rules.timeoutsHint")}>
          <NumberStepper min={0} max={5} aria-label={t("dashboard:rules.timeoutsPerTeam")} value={timeouts} onChange={setTimeouts} />
        </FormField>
      </PropGrid>
      <PropGrid columns={2}>
        <PropSwitch
          label={t("dashboard:rules.optionalTb")}
          hint={t("dashboard:rules.optionalTbHint")}
          checked={optionalTb}
          onCheckedChange={setOptionalTb}
        />
        <PropSwitch label={t("dashboard:ruleExtras.warmups")} checked={warmups} onCheckedChange={setWarmups} />
      </PropGrid>
      {qualSummary.length > 0 ? (
        <p className="prop-field__note">
          {t("dashboard:rules.topN")}: {qualSummary.map((q) => `${q.name} (${q.topN})`).join(" · ")}
        </p>
      ) : null}
    </StepForm>
  )
}
