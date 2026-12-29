"use client"

import { withFmRules } from '@osutourney/contracts/fm-rules-inheritance';
import { computeQualifierTopN, type GroupBypassLike } from '@osutourney/contracts/qualifier-advancement';
import { readRosterRules } from '@osutourney/contracts/roster-rules';
import { normalizeEnabledRoundCodes } from '@osutourney/contracts/round-templates';
import { Button, NumberStepper, Segmented, Stack, Switch, Text } from "@osutourney/ui"
import { IconRestore } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import {
  BroadcastTemplatesFields,
  broadcastDraftFrom,
  broadcastPatchFrom,
  EMPTY_BROADCAST_TEMPLATES,
  type BroadcastTemplatesDraft,
} from "@/components/broadcast-templates-fields"
import { MatchRuleExtras, WarmupsSwitch } from "@/features/settings/match-rule-extras"
import { RollOutcomeField } from "@/components/roll-outcome-field"
import { useNotify } from "@/components/notify/toast"
import { listEditionDivisions } from "@/features/divisions/api"
import { patchEdition, patchEditionMatchRules } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  FmRulesInheritEditor,
  fmRulesDraftFrom,
  fmRulesFromDraft,
} from "@/features/mappool/fm-rules-inherit"
import {
  sameDraft,
  SettingsCard,
  SettingsGrid,
  SettingsSaveBar,
  SettingsSwitchRow,
  SettingsToggle,
} from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import {
  applyRuleExtras,
  bestOfFromFirstTo,
  coerceRollOutcome,
  EMPTY_RULE_EXTRAS,
  firstToFromSeries,
  readRuleExtras,
  rollOutcomesForDraft,
  type RuleExtras,
} from "@/lib/rule-extras"

type Row = Record<string, unknown>

/** The 11 autoreferee timers, in wireframe order, with the autoreferee defaults (seconds). */
const TIMER_DEFAULTS = {
  joinSec: 600,
  warmupVoteSec: 180,
  warmupPickSec: 120,
  downloadReadySec: 120,
  downloadGraceSec: 120,
  draftActionSec: 120,
  rollChoiceSec: 120,
  abortGraceSec: 30,
  playerLagAbortSec: 120,
  abortReadySec: 90,
  qualCloseSec: 60,
  timeoutSec: 120,
} as const
type TimerKey = keyof typeof TIMER_DEFAULTS
const TIMER_KEYS = Object.keys(TIMER_DEFAULTS) as TimerKey[]
const WARMUP_TIMERS: readonly TimerKey[] = ["warmupVoteSec", "warmupPickSec"]

type Draft = {
  format: string
  lineupMode: string
  bestOf: string
  bans: string
  protects: string
  maxAborts: string
  timeoutsPerTeam: string
  optionalTb: boolean
  qualPoolRuns: string
  timers: Record<TimerKey, string>
  extras: RuleExtras
  broadcast: BroadcastTemplatesDraft
}

/** One read-only "how many advance" line per qualifier division. */
type TopNLine = { id: string; name: string; text: string; missing: boolean }

const text = (value: unknown, fallback: string) => (value == null || value === "" ? fallback : String(value))

function defaultDraft(): Draft {
  return {
    format: "team_match",
    lineupMode: "strict",
    bestOf: "5",
    bans: "2",
    protects: "1",
    maxAborts: "2",
    timeoutsPerTeam: "1",
    optionalTb: true,
    qualPoolRuns: "1",
    timers: Object.fromEntries(TIMER_KEYS.map((key) => [key, String(TIMER_DEFAULTS[key])])) as Record<TimerKey, string>,
    extras: EMPTY_RULE_EXTRAS,
    broadcast: EMPTY_BROADCAST_TEMPLATES,
  }
}

function draftFrom(rules: Row): Draft {
  const base = defaultDraft()
  const timers = asRecord(rules.timers) ?? {}
  const draft = asRecord(rules.draft) ?? {}
  const snake = (key: string) => key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)
  return {
    format: text(rules.format, base.format),
    lineupMode: text(rules.lineupMode, base.lineupMode),
    bestOf: String(bestOfFromFirstTo(firstToFromSeries(draft.firstTo, draft.bestOf, 3))),
    bans: text(draft.bansPerTeam, base.bans),
    protects: text(draft.protectsPerTeam, base.protects),
    maxAborts: text(rules.maxAbortsPerMap, base.maxAborts),
    timeoutsPerTeam: text(rules.timeoutsPerTeam, base.timeoutsPerTeam),
    optionalTb: rules.optionalTb !== false,
    qualPoolRuns: text(rules.qualPoolRuns, base.qualPoolRuns),
    timers: Object.fromEntries(
      TIMER_KEYS.map((key) => {
        const stored = timers[key] ?? timers[snake(key)] ?? (key === "qualCloseSec" ? rules.qualCloseSec : undefined)
        return [key, text(stored, String(TIMER_DEFAULTS[key]))]
      }),
    ) as Record<TimerKey, string>,
    extras: readRuleExtras(rules),
    broadcast: broadcastDraftFrom(rules),
  }
}

/** Stored advancement without a manual `topN` (that value is computed now). */
function advancementWithoutTopN(value: unknown): Row {
  const advancement: Row = { ...(asRecord(value) ?? {}) }
  delete advancement.topN
  return advancement
}

function groupBypassFrom(editionSettings: unknown): GroupBypassLike | undefined {
  return asRecord(asRecord(editionSettings)?.structure)?.groupBypass as GroupBypassLike | undefined
}

/**
 * Settings → Rules: series and draft open; notices, lobby, timers, extras, Free Mod and broadcast
 * folded. Every block shares one save bar.
 */
export function RulesTab({ edition, editionId }: { edition: Row; editionId: string }) {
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
  const stored = asRecord(asRecord(editionSettings)?.match_rules ?? asRecord(editionSettings)?.matchRules) ?? {}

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

  return (
    <Stack>
      <SettingsCard
        title={t("dashboard:rules.sectionSeries")}
        description={t("dashboard:rules.matchHint")}
        badge={t("dashboard:rules.badgeDefaults")}
        actions={
          <Button type="button" variant="ghost" size="sm" disabled={save.isPending} onClick={resetToDefaults}>
            <IconRestore size={16} />
            {t("dashboard:rules.reset")}
          </Button>
        }
      >
        <SettingsGrid columns={4}>
          <FormField
            label={t("dashboard:rules.bestOf")}
            description={t("dashboard:rules.bestOfHint")}
            note={t("dashboard:rules.seriesLengthHint", {
              bestOf: String(bestOf),
              firstTo: String(firstToFromSeries(undefined, bestOf)),
            })}
          >
            <NumberStepper
              min={1}
              max={25}
              step={2}
              aria-label={t("dashboard:rules.bestOf")}
              value={draft.bestOf}
              onChange={(value) => patch({ bestOf: value })}
            />
          </FormField>
          <FormField
            label={t("dashboard:rules.playersPerSide")}
            description={t("dashboard:rules.playersPerSideFromTeamSize", { teamSize: String(teamSize) })}
          >
            <NumberStepper readOnly aria-label={t("dashboard:rules.playersPerSide")} value={teamSize} onChange={() => undefined} />
          </FormField>
          <FormField
            className="prop-field--span-2"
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
              value={draft.lineupMode}
              onValueChange={(lineupMode) => patch({ lineupMode })}
              options={[
                { value: "strict", label: t("dashboard:rules.lineupStrict") },
                { value: "flexible", label: t("dashboard:rules.lineupFlexible") },
              ]}
            />
          </FormField>
          <FormField
            className="prop-field--span-full"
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
              value={draft.format}
              onValueChange={(format) => patch({ format })}
              options={[
                { value: "team_match", label: t("dashboard:rules.formatTeam") },
                { value: "qualifier", label: t("dashboard:rules.formatQualifier") },
                { value: "play_all", label: t("dashboard:rules.formatPlayAll") },
              ]}
            />
          </FormField>
        </SettingsGrid>
        <SettingsGrid columns={2}>
          <SettingsToggle
            title={t("dashboard:rules.optionalTb")}
            description={t("dashboard:rules.optionalTbHint")}
            checked={draft.optionalTb}
            onCheckedChange={(optionalTb) => patch({ optionalTb })}
          />
          <WarmupsSwitch value={draft.extras.warmups} onChange={(warmups) => patchExtras({ ...draft.extras, warmups })} />
        </SettingsGrid>
      </SettingsCard>

      <SettingsCard title={t("dashboard:rules.sectionDraft")}>
        <SettingsGrid columns={4}>
          <FormField label={t("dashboard:rules.bansPerTeam")} description={t("dashboard:rules.bansHint")}>
            <NumberStepper
              min={0}
              max={10}
              aria-label={t("dashboard:rules.bansPerTeam")}
              value={draft.bans}
              onChange={(bans) => setDraftCounts({ bans })}
            />
          </FormField>
          <FormField label={t("dashboard:rules.protectsPerTeam")} description={t("dashboard:rules.protectsHint")}>
            <NumberStepper
              min={0}
              max={10}
              aria-label={t("dashboard:rules.protectsPerTeam")}
              value={draft.protects}
              onChange={(protects) => setDraftCounts({ protects })}
            />
          </FormField>
          <div className="prop-field--span-2">
            <RollOutcomeField
              bansPerTeam={bansCount}
              protectsPerTeam={protectsCount}
              value={draft.extras.rollOutcome}
              onChange={(rollOutcome) => patchExtras({ ...draft.extras, rollOutcome })}
            />
          </div>
        </SettingsGrid>
        <MatchRuleExtras
          value={draft.extras}
          onChange={patchExtras}
          withWarmups={false}
          withWinCondition={false}
          withRollOutcome={false}
          showSoftTimers={false}
          showMp={false}
          showSameModStreaks={false}
          tiers={tiers}
          headings={false}
        />
      </SettingsCard>

      <SettingsCard title={t("dashboard:rules.sectionNotices")} collapsible defaultOpen={false}>
        <MatchRuleExtras
          value={draft.extras}
          onChange={patchExtras}
          withWarmups={false}
          withWinCondition={false}
          withRollOutcome={false}
          showDraft={false}
          showMp={false}
          headings={false}
        />
      </SettingsCard>

      <SettingsCard title={t("dashboard:rules.sectionLobby")} collapsible defaultOpen={false}>
        <MatchRuleExtras
          value={draft.extras}
          onChange={patchExtras}
          withWarmups={false}
          withWinCondition
          withRollOutcome={false}
          showDraft={false}
          showSoftTimers={false}
          headings={false}
        />
      </SettingsCard>

      <SettingsCard
        title={t("dashboard:rules.timersTitle")}
        description={t("dashboard:rules.timersHint")}
        badge={t("dashboard:rules.badgeAutoref")}
        collapsible
        defaultOpen={false}
      >
        <SettingsGrid columns={4}>{TIMER_KEYS.map(timerInput)}</SettingsGrid>
      </SettingsCard>

      <SettingsCard
        title={t("dashboard:rules.sectionMore")}
        description={t("dashboard:rules.sectionMoreHint")}
        collapsible
        defaultOpen={false}
      >
        <SettingsGrid columns={4}>
          <FormField label={t("dashboard:rules.maxAborts")} description={t("dashboard:rules.maxAbortsHint")}>
            <NumberStepper
              min={0}
              max={10}
              aria-label={t("dashboard:rules.maxAborts")}
              value={draft.maxAborts}
              onChange={(maxAborts) => patch({ maxAborts })}
            />
          </FormField>
          <FormField label={t("dashboard:rules.timeoutsPerTeam")} description={t("dashboard:rules.timeoutsHint")}>
            <NumberStepper
              min={0}
              max={5}
              aria-label={t("dashboard:rules.timeoutsPerTeam")}
              value={draft.timeoutsPerTeam}
              onChange={(timeoutsPerTeam) => patch({ timeoutsPerTeam })}
            />
          </FormField>
          <FormField label={t("dashboard:rules.qualPoolRuns")} description={t("dashboard:rules.qualPoolRunsHint")}>
            <NumberStepper
              min={1}
              max={20}
              aria-label={t("dashboard:rules.qualPoolRuns")}
              value={draft.qualPoolRuns}
              onChange={(qualPoolRuns) => patch({ qualPoolRuns })}
            />
          </FormField>
          <FormField label={t("dashboard:rules.topN")} description={t("dashboard:rules.advancementHint")}>
            <Stack spacing="tight">
              {topNLines.length === 0 ? <Text muted>{t("dashboard:rules.topNNoQualifiers")}</Text> : null}
              {topNLines.map((line) => (
                <Text key={line.id} muted={line.missing}>
                  {line.name}: {line.text}
                </Text>
              ))}
            </Stack>
          </FormField>
        </SettingsGrid>
        <MatchRuleExtras
          value={draft.extras}
          onChange={patchExtras}
          withWarmups={false}
          withWinCondition={false}
          withRollOutcome={false}
          showSoftTimers={false}
          showMp={false}
          showSameModStreaks
          showSpecialRules={false}
          headings={false}
        />
      </SettingsCard>

      <SettingsCard
        title={t("dashboard:rules.fmTitle")}
        description={t("dashboard:rules.fmHint")}
        collapsible
        defaultOpen={fmEnabled}
      >
        <SettingsSwitchRow
          title={t("dashboard:rules.fmEnable")}
          description={fmEnabled ? t("dashboard:rules.fmScopeHelp.per_team") : t("dashboard:rules.fmOff")}
          control={
            <Switch
              checked={fmEnabled}
              onCheckedChange={(on) => setFm({ ...fm, mode: on ? "custom" : "inherit" })}
              aria-label={t("dashboard:rules.fmEnable")}
            />
          }
        />
        {fmEnabled ? <FmRulesInheritEditor draft={fm} onChange={setFm} hideModeSelect /> : null}
      </SettingsCard>

      <SettingsCard
        title={t("dashboard:rules.sectionBroadcast")}
        description={t("dashboard:rules.sectionBroadcastHint")}
        collapsible
        defaultOpen={false}
      >
        <BroadcastTemplatesFields value={draft.broadcast} onChange={(broadcast) => patch({ broadcast })} />
      </SettingsCard>

      <SettingsSaveBar dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} onDiscard={discard} />
    </Stack>
  )
}
