"use client"

import {
  computeQualifierTopN,
  normalizeEnabledRoundCodes,
  withFmRules,
  type GroupBypassLike,
} from "@osutourney/contracts"
import { Button, Input, Stack, Switch, Toolbar, Text } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import {
  BroadcastTemplatesFields,
  broadcastDraftFrom,
  broadcastPatchFrom,
  EMPTY_BROADCAST_TEMPLATES,
  type BroadcastTemplatesDraft,
} from "@/components/broadcast-templates-fields"
import { MatchRuleExtras, WarmupsSwitch } from "@/components/match-rule-extras"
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
import { SettingsCard, SettingsGrid, SettingsSwitchRow } from "@/features/settings/settings-card"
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

/** Settings → Rules: edition defaults for Match rules, Free Mod rules and the autoreferee Timers. */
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
  const topNLines: TopNLine[] = ((divisionsQuery.data ?? []) as Row[]).flatMap((division): TopNLine[] => {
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

  const [draft, setDraft] = useState<Draft>(() => draftFrom(stored))
  const [fm, setFm] = useState(() => fmRulesDraftFrom(editionSettings))

  const reseed = useCallback(() => {
    setDraft(draftFrom(stored))
    setFm(fmRulesDraftFrom(editionSettings))
    // `stored` is derived from `editionSettings`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editionSettings])
  useEffect(reseed, [reseed])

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
        // Qualifier → bracket seeds as soon as the lobby finishes (no delay UI).
        advancement: {
          ...advancementWithoutTopN(stored.advancement),
          type: "top_n",
          autoApplyAfterSec: 0,
        },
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
      <Input
        type="number"
        min={0}
        value={draft.timers[key]}
        disabled={!draft.extras.warmups && WARMUP_TIMERS.includes(key)}
        onChange={(event) => patch({ timers: { ...draft.timers, [key]: event.target.value } })}
      />
    </FormField>
  )

  const fmEnabled = fm.mode === "custom"
  const teamSize = Number(edition.teamSize ?? edition.team_size) || 1

  return (
    <Stack spacing="loose">
      {/* Spodai-like single card: series → draft → soft notices → lobby. Extra knobs stay below. */}
      <SettingsCard
        title={t("dashboard:rules.matchTitle")}
        description={t("dashboard:rules.matchHint")}
        badge={t("dashboard:rules.badgeDefaults")}
      >
        <Text style={{ fontWeight: 600 }}>{t("dashboard:rules.sectionSeries")}</Text>
        <SettingsGrid columns={2}>
          <FormField
            label={t("dashboard:rules.bestOf")}
            description={
              <>
                {t("dashboard:rules.bestOfHint")}{" "}
                {t("dashboard:rules.seriesLengthHint", {
                  bestOf: String(Math.max(1, Number(draft.bestOf) || 1)),
                  firstTo: String(firstToFromSeries(undefined, Number(draft.bestOf) || 1)),
                })}
              </>
            }
          >
            <Input type="number" min={1} step={2} value={draft.bestOf} onChange={(e) => patch({ bestOf: e.target.value })} />
          </FormField>
          <FormField
            label={t("dashboard:rules.format")}
            description={t("dashboard:rules.formatHint")}
            optionsHelp={[
              { label: t("dashboard:rules.formatTeam"), description: t("dashboard:rules.formatHelp.team_match") },
              { label: t("dashboard:rules.formatQualifier"), description: t("dashboard:rules.formatHelp.qualifier") },
              { label: t("dashboard:rules.formatPlayAll"), description: t("dashboard:rules.formatHelp.play_all") },
            ]}
          >
            <EntitySelect
              value={draft.format}
              onValueChange={(next) => patch({ format: next ?? "team_match" })}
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
            <EntitySelect
              value={draft.lineupMode}
              onValueChange={(next) => patch({ lineupMode: next ?? "strict" })}
              options={[
                { value: "strict", label: t("dashboard:rules.lineupStrict") },
                { value: "flexible", label: t("dashboard:rules.lineupFlexible") },
              ]}
            />
          </FormField>
          <FormField
            label={t("dashboard:rules.playersPerSide")}
            description={t("dashboard:rules.playersPerSideFromTeamSize", { teamSize: String(teamSize) })}
          >
            <Input type="number" value={String(teamSize)} disabled readOnly />
          </FormField>
        </SettingsGrid>
        <SettingsSwitchRow
          title={t("dashboard:rules.optionalTb")}
          description={t("dashboard:rules.optionalTbHint")}
          control={
            <Switch
              checked={draft.optionalTb}
              onCheckedChange={(optionalTb) => patch({ optionalTb })}
              aria-label={t("dashboard:rules.optionalTb")}
            />
          }
        />
        <WarmupsSwitch value={draft.extras.warmups} onChange={(warmups) => patchExtras({ ...draft.extras, warmups })} />

        <Text style={{ fontWeight: 600 }}>{t("dashboard:rules.sectionDraft")}</Text>
        <SettingsGrid columns={2}>
          <FormField label={t("dashboard:rules.bansPerTeam")} description={t("dashboard:rules.bansHint")}>
            <Input type="number" min={0} value={draft.bans} onChange={(e) => setDraftCounts({ bans: e.target.value })} />
          </FormField>
          <FormField label={t("dashboard:rules.protectsPerTeam")} description={t("dashboard:rules.protectsHint")}>
            <Input type="number" min={0} value={draft.protects} onChange={(e) => setDraftCounts({ protects: e.target.value })} />
          </FormField>
          <RollOutcomeField
            bansPerTeam={bansCount}
            protectsPerTeam={protectsCount}
            value={draft.extras.rollOutcome}
            onChange={(rollOutcome) => patchExtras({ ...draft.extras, rollOutcome })}
          />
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
          headings={false}
        />

        <Text style={{ fontWeight: 600 }}>{t("dashboard:rules.sectionNotices")}</Text>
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

        <Text style={{ fontWeight: 600 }}>{t("dashboard:rules.sectionLobby")}</Text>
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
        title={t("dashboard:rules.sectionBroadcast")}
        description={t("dashboard:rules.sectionBroadcastHint")}
        badge={t("dashboard:rules.badgeDefaults")}
      >
        <BroadcastTemplatesFields
          value={draft.broadcast}
          onChange={(broadcast) => patch({ broadcast })}
        />
      </SettingsCard>

      <SettingsCard
        title={t("dashboard:rules.sectionMore")}
        description={t("dashboard:rules.sectionMoreHint")}
        badge={t("dashboard:rules.badgeDefaults")}
      >
        <SettingsGrid columns={2}>
          <FormField label={t("dashboard:rules.maxAborts")} description={t("dashboard:rules.maxAbortsHint")}>
            <Input type="number" min={0} max={10} value={draft.maxAborts} onChange={(e) => patch({ maxAborts: e.target.value })} />
          </FormField>
          <FormField label={t("dashboard:rules.timeoutsPerTeam")} description={t("dashboard:rules.timeoutsHint")}>
            <Input
              type="number"
              min={0}
              max={5}
              value={draft.timeoutsPerTeam}
              onChange={(e) => patch({ timeoutsPerTeam: e.target.value })}
            />
          </FormField>
          <FormField label={t("dashboard:rules.qualPoolRuns")} description={t("dashboard:rules.qualPoolRunsHint")}>
            <Input type="number" min={1} max={20} value={draft.qualPoolRuns} onChange={(e) => patch({ qualPoolRuns: e.target.value })} />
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
        <Text muted>{t("dashboard:ruleExtras.sameModHint")}</Text>
        <MatchRuleExtras
          value={draft.extras}
          onChange={patchExtras}
          withWarmups={false}
          withWinCondition={false}
          withRollOutcome={false}
          showSoftTimers={false}
          showMp={false}
          showSameModStreaks
          headings={false}
        />
      </SettingsCard>

      <SettingsCard
        title={t("dashboard:rules.fmTitle")}
        description={t("dashboard:rules.fmHint")}
        badge={t("dashboard:rules.badgeDefaults")}
      >
        <SettingsSwitchRow
          title={t("dashboard:rules.fmEnable")}
          control={
            <Switch
              checked={fmEnabled}
              onCheckedChange={(on) => setFm({ ...fm, mode: on ? "custom" : "inherit" })}
              aria-label={t("dashboard:rules.fmEnable")}
            />
          }
        />
        {fmEnabled ? (
          <>
            <FormField
              label={t("dashboard:rules.fmScope")}
              description={t("dashboard:rules.fmScopeHint")}
              optionsHelp={[
                {
                  label: t("dashboard:rules.fmScopePerTeam"),
                  description: t("dashboard:rules.fmScopeHelp.per_team"),
                },
              ]}
            >
              <EntitySelect
                value="per_team"
                onValueChange={() => undefined}
                options={[{ value: "per_team", label: t("dashboard:rules.fmScopePerTeam") }]}
              />
            </FormField>
            <FmRulesInheritEditor draft={fm} onChange={setFm} hideModeSelect />
          </>
        ) : (
          <Text muted>{t("dashboard:rules.fmOff")}</Text>
        )}
      </SettingsCard>

      <SettingsCard
        title={t("dashboard:rules.timersTitle")}
        description={t("dashboard:rules.timersHint")}
        badge={t("dashboard:rules.badgeAutoref")}
      >
        <SettingsGrid columns={4}>{TIMER_KEYS.map(timerInput)}</SettingsGrid>
      </SettingsCard>

      <Toolbar>
        <Button loading={save.isPending} onClick={() => save.mutate()}>
          {t("dashboard:rules.save")}
        </Button>
        <Button variant="outline" disabled={save.isPending} onClick={resetToDefaults}>
          {t("dashboard:rules.reset")}
        </Button>
        <Text muted>{t("dashboard:rules.footerHint")}</Text>
      </Toolbar>
    </Stack>
  )
}
