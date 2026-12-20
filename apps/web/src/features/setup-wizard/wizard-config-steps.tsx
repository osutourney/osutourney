"use client"

import {
  computeQualifierTopN,
  normalizeEnabledRoundCodes,
  normalizeTeamFormationMode,
  type GroupBypassLike,
} from "@osutourney/contracts"
import { Combobox, Input, NumberStepper, PropGrid, PropSwitch, Segmented } from "@osutourney/ui"
import { IconBolt, IconCalendarTime } from "@tabler/icons-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import { DateTimeField, DateTimeRangeField } from "@/components/datetime-range-field"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { ROUND_CODE_OPTIONS, roundCodeLabel, type RoundCode } from "@/features/competition/round-options"
import { patchEdition, patchEditionMatchRules, patchTournament } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings, readTournamentSettings } from "@/features/settings/config"
import { GamemodeField, TeamFormationField, WinConditionField } from "@/features/settings/edition-fields"
import { todayKey } from "@/lib/availability-grid"
import { asRecord } from "@/lib/format-record"
import { bestOfFromFirstTo, firstToFromSeries } from "@/lib/rule-extras"
import {
  detectDeviceTimezone,
  fromTimezoneInputValue,
  listIanaTimezones,
  resolveTournamentTimezone,
  toTimezoneInputValue,
} from "@/lib/tournament-timezone"

type Row = Record<string, unknown>

const DEFAULT_TIMERS = {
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

const BYPASS_ROUND_CODES = ROUND_CODE_OPTIONS.filter(
  (code) => code !== "qualifiers" && code !== "groups",
)

/** `form` id the wizard footer submits ("Save and continue" is the footer's only primary). */
export const WIZARD_STEP_FORM_ID = "setup-wizard-step"

export type WizardStepState = { saving: boolean; canSubmit: boolean }

/** Props every form step shares: the footer drives submit, the step reports its state. */
type FormStepProps = {
  onSaved: () => void
  onStateChange: (state: WizardStepState) => void
}

/** Step body as a form the footer button submits (`form={WIZARD_STEP_FORM_ID}`). */
function StepForm({
  saving,
  canSubmit,
  onSubmit,
  onStateChange,
  children,
}: {
  saving: boolean
  canSubmit: boolean
  onSubmit: () => void
  onStateChange: (state: WizardStepState) => void
  children: ReactNode
}) {
  useEffect(() => onStateChange({ saving, canSubmit }), [saving, canSubmit, onStateChange])
  return (
    <form
      id={WIZARD_STEP_FORM_ID}
      noValidate
      className="setup-wizard__form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        if (canSubmit && !saving) onSubmit()
      }}
    >
      {children}
    </form>
  )
}

/** Step 1: edition identity, team sizing and time zone. */
export function FormatStep({
  edition,
  tournament,
  editionId,
  tournamentId,
  onSaved,
  onStateChange,
}: FormStepProps & {
  edition: Row
  tournament: Row
  editionId: string
  tournamentId: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const editionSettings = asRecord(edition.settings) ?? {}
  const tournamentSettings = useMemo(() => readTournamentSettings(tournament.settings), [tournament.settings])
  const parsedEdition = useMemo(() => readEditionSettings(edition.settings), [edition.settings])
  const timezones = useMemo(() => listIanaTimezones(), [])

  const [name, setName] = useState("")
  const [shortName, setShortName] = useState("")
  const [gamemode, setGamemode] = useState("osu")
  const [winCondition, setWinCondition] = useState("score_v2")
  const [teamSize, setTeamSize] = useState("4")
  const [teamRoster, setTeamRoster] = useState("8")
  const [teamFormationMode, setTeamFormationMode] = useState("players")
  const [timezone, setTimezone] = useState("UTC")

  useEffect(() => {
    setName(String(edition.name ?? ""))
    setShortName(String(edition.shortName ?? edition.short_name ?? ""))
    setGamemode(String(edition.gamemode ?? "osu"))
    setWinCondition(String(edition.winCondition ?? edition.win_condition ?? "score_v2"))
    setTeamSize(String(edition.teamSize ?? edition.team_size ?? "4"))
    setTeamRoster(String(edition.teamRoster ?? edition.team_roster ?? "8"))
    setTeamFormationMode(normalizeTeamFormationMode(edition.teamFormationMode ?? edition.team_formation_mode))
    setTimezone(parsedEdition.timezone ?? tournamentSettings.timezone ?? detectDeviceTimezone())
  }, [edition, parsedEdition.timezone, tournamentSettings.timezone])

  const save = useMutation({
    mutationFn: async () => {
      const nextTeamSize = Math.max(1, Number(teamSize) || 1)
      const nextTeamRoster = Math.max(nextTeamSize, Number(teamRoster) || nextTeamSize)
      const banchoLabel =
        winCondition === "score_v2"
          ? "ScoreV2"
          : winCondition === "accuracy"
            ? "Accuracy"
            : winCondition === "combo"
              ? "Combo"
              : "Score"
      const matchRules = asRecord(editionSettings.match_rules) ?? {}
      const mp = asRecord(matchRules.mp) ?? {}
      const editionSettingsWithoutTz = { ...editionSettings }
      delete editionSettingsWithoutTz.timezone
      await patchEdition(editionId, {
        name: name.trim() || undefined,
        shortName: shortName.trim() || undefined,
        gamemode,
        winCondition,
        teamSize: nextTeamSize,
        teamRoster: nextTeamRoster,
        teamFormationMode,
        settings: {
          ...editionSettingsWithoutTz,
          match_rules: {
            ...matchRules,
            playersPerSide: nextTeamSize,
            mp: { ...mp, winCondition: banchoLabel },
          },
        },
      })
      if (tournamentId) {
        await patchTournament(tournamentId, {
          settings: { ...(asRecord(tournament.settings) ?? {}), timezone },
        })
      }
    },
    onSuccess: () => {
      notify.success(t("dashboard:edition.identitySaved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      if (tournamentId) void qc.invalidateQueries({ queryKey: ["dash-tournament", tournamentId] })
      onSaved()
    },
    onError: (error) => notify.error(error),
  })

  return (
    <StepForm saving={save.isPending} canSubmit={Boolean(name.trim())} onSubmit={() => save.mutate()} onStateChange={onStateChange}>
      <PropGrid columns={2}>
        <FormField label={t("dashboard:edition.editionName")} description={t("dashboard:edition.nameHint")}>
          <Input value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:edition.shortName")} description={t("dashboard:edition.shortNameHint")}>
          <Input value={shortName} onChange={(e) => setShortName(e.target.value)} placeholder="OT" />
        </FormField>
        <GamemodeField value={gamemode} onChange={setGamemode} />
        <WinConditionField value={winCondition} onChange={setWinCondition} />
      </PropGrid>
      <PropGrid columns={4}>
        <FormField label={t("dashboard:edition.teamSize")} description={t("dashboard:edition.teamSizeHint")}>
          <NumberStepper min={1} max={8} aria-label={t("dashboard:edition.teamSize")} value={teamSize} onChange={setTeamSize} />
        </FormField>
        <FormField label={t("dashboard:edition.teamRoster")} description={t("dashboard:edition.teamRosterHint")}>
          <NumberStepper min={1} max={32} aria-label={t("dashboard:edition.teamRoster")} value={teamRoster} onChange={setTeamRoster} />
        </FormField>
        <TeamFormationField className="prop-field--span-2" value={teamFormationMode} onChange={setTeamFormationMode} />
        <FormField
          className="prop-field--span-2"
          label={t("dashboard:settings.timezone")}
          description={t("dashboard:settings.timezoneHint")}
        >
          <Combobox
            value={timezone}
            onValueChange={(next) => next && setTimezone(next)}
            options={timezones.map((tz) => ({ value: tz, label: tz }))}
            placeholder="UTC"
            aria-label={t("dashboard:settings.timezone")}
          />
        </FormField>
      </PropGrid>
    </StepForm>
  )
}

/** Step 2: Match rules defaults. */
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
  const editionSettings = asRecord(edition.settings) ?? {}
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

  const bypass = asRecord(editionSettings.structure)?.groupBypass as GroupBypassLike | undefined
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
        advancement: { ...adv, type: "top_n", autoApplyAfterSec: Number(adv.autoApplyAfterSec) || 3600 },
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

/** Step 3: Schedule, dates, pace, and optional seed bypass. */
export function ScheduleStep({
  edition,
  tournament,
  editionId,
  onSaved,
  onStateChange,
}: FormStepProps & {
  edition: Row
  tournament: Row
  editionId: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const editionSettings = edition.settings
  const parsed = useMemo(() => readEditionSettings(editionSettings), [editionSettings])
  const clockTz = resolveTournamentTimezone(tournament.settings, editionSettings)
  const minDate = todayKey()

  const [registration, setRegistration] = useState({ start: "", end: "" })
  const [screening, setScreening] = useState({ start: "", end: "" })
  const [startsAt, setStartsAt] = useState("")
  const [pace, setPace] = useState<"scheduled" | "live">("scheduled")
  const [bypassEnabled, setBypassEnabled] = useState(false)
  const [seedFrom, setSeedFrom] = useState("1")
  const [seedTo, setSeedTo] = useState("8")
  const [targetRoundCode, setTargetRoundCode] = useState("ro32")

  useEffect(() => {
    const toInput = (value: unknown) =>
      toTimezoneInputValue(
        typeof value === "string" || value instanceof Date ? value : value == null ? null : String(value),
        clockTz,
      )
    const options = parsed.scheduleOptions
    const structure = asRecord(asRecord(editionSettings)?.structure) ?? {}
    const bypass = asRecord(structure.groupBypass) ?? {}
    setRegistration({
      start: toInput(edition.registrationOpensAt ?? edition.registration_opens_at),
      end: toInput(edition.registrationClosesAt ?? edition.registration_closes_at),
    })
    setScreening({
      start: toInput(options.screeningStartsAt),
      end: toInput(options.screeningEndsAt),
    })
    setStartsAt(toInput(edition.startsAt ?? edition.starts_at))
    setPace(structure.pace === "live" ? "live" : "scheduled")
    setBypassEnabled(bypass.enabled === true)
    setSeedFrom(String(typeof bypass.seedFrom === "number" ? bypass.seedFrom : 1))
    setSeedTo(String(typeof bypass.seedTo === "number" ? bypass.seedTo : 8))
    const target = typeof bypass.targetRoundCode === "string" ? bypass.targetRoundCode : "ro32"
    setTargetRoundCode(BYPASS_ROUND_CODES.includes(target as (typeof BYPASS_ROUND_CODES)[number]) ? target : "ro32")
  }, [edition, editionSettings, parsed, clockTz])

  const save = useMutation({
    mutationFn: () =>
      patchEdition(editionId, {
        registrationOpensAt: fromTimezoneInputValue(registration.start, clockTz),
        registrationClosesAt: fromTimezoneInputValue(registration.end, clockTz),
        startsAt: fromTimezoneInputValue(startsAt, clockTz),
        settings: {
          ...(asRecord(editionSettings) ?? {}),
          structure: {
            ...(asRecord(asRecord(editionSettings)?.structure) ?? {}),
            pace,
            groupBypass: bypassEnabled
              ? {
                  enabled: true,
                  seedFrom: Math.max(1, Number(seedFrom) || 1),
                  seedTo: Math.max(1, Number(seedTo) || 1),
                  targetRoundCode,
                }
              : { enabled: false },
          },
          scheduleOptions: {
            ...parsed.scheduleOptions,
            screeningStartsAt: fromTimezoneInputValue(screening.start, clockTz),
            screeningEndsAt: fromTimezoneInputValue(screening.end, clockTz),
          },
        },
      }),
    onSuccess: () => {
      notify.success(t("dashboard:edition.scheduleSaved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      onSaved()
    },
    onError: (error) => notify.error(error),
  })

  const rangeLabels = {
    start: t("dashboard:edition.rangeFrom"),
    end: t("dashboard:edition.rangeTo"),
    empty: t("dashboard:edition.dateNotSet"),
  }

  return (
    <StepForm
      saving={save.isPending}
      canSubmit={Boolean(registration.start && registration.end && startsAt)}
      onSubmit={() => save.mutate()}
      onStateChange={onStateChange}
    >
      <PropGrid columns={2}>
        <DateTimeRangeField
          label={t("dashboard:edition.registration")}
          start={registration.start}
          end={registration.end}
          onChange={setRegistration}
          labels={rangeLabels}
          min={minDate}
        />
        <DateTimeRangeField
          label={t("dashboard:edition.screening")}
          start={screening.start}
          end={screening.end}
          onChange={setScreening}
          labels={rangeLabels}
          min={minDate}
        />
        <DateTimeField
          label={t("dashboard:edition.startsAt")}
          value={startsAt}
          onChange={setStartsAt}
          empty={rangeLabels.empty}
          min={minDate}
        />
        <FormField
          label={t("dashboard:structure.pace")}
          optionsHelp={[
            { label: t("dashboard:structure.paceScheduled"), description: t("dashboard:structure.paceScheduledHint") },
            { label: t("dashboard:structure.paceLive"), description: t("dashboard:structure.paceLiveHint") },
          ]}
        >
          <Segmented
            block
            aria-label={t("dashboard:structure.pace")}
            value={pace}
            onValueChange={setPace}
            options={[
              { value: "scheduled", label: t("dashboard:structure.paceScheduled"), icon: <IconCalendarTime size={16} /> },
              { value: "live", label: t("dashboard:structure.paceLive"), icon: <IconBolt size={16} /> },
            ]}
          />
        </FormField>
        <PropSwitch
          span="full"
          label={t("dashboard:structure.groupBypassEnabled")}
          hint={t("dashboard:structure.groupBypassHint")}
          checked={bypassEnabled}
          onCheckedChange={setBypassEnabled}
        />
      </PropGrid>
      {bypassEnabled ? (
        <PropGrid columns={4}>
          <FormField label={t("dashboard:structure.seedFrom")}>
            <NumberStepper min={1} aria-label={t("dashboard:structure.seedFrom")} value={seedFrom} onChange={setSeedFrom} />
          </FormField>
          <FormField label={t("dashboard:structure.seedTo")}>
            <NumberStepper min={1} aria-label={t("dashboard:structure.seedTo")} value={seedTo} onChange={setSeedTo} />
          </FormField>
          <FormField
            className="prop-field--span-2"
            label={t("dashboard:structure.targetRoundCode")}
            description={t("dashboard:structure.groupBypassTargetHint")}
          >
            <EntitySelect
              value={targetRoundCode}
              onValueChange={(next) => next && setTargetRoundCode(next)}
              options={BYPASS_ROUND_CODES.map((code) => ({
                value: code,
                label: roundCodeLabel(code as RoundCode),
              }))}
            />
          </FormField>
        </PropGrid>
      ) : null}
    </StepForm>
  )
}

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Step 4: Optional eligibility (open ranks allowed — empty fields mean no limit). */
export function EligibilityStep({
  edition,
  editionId,
  onSaved,
  onStateChange,
}: FormStepProps & {
  edition: Row
  editionId: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [minRank, setMinRank] = useState("")
  const [maxRank, setMaxRank] = useState("")
  const [maxPerformance, setMaxPerformance] = useState("")

  useEffect(() => {
    const stored = asRecord(asRecord(edition.settings)?.eligibility) ?? {}
    const valueOf = (...keys: string[]) => {
      for (const key of keys) {
        const fromStored = stored[key]
        if (fromStored != null && !Array.isArray(fromStored)) return String(fromStored)
        const fromEdition = edition[key]
        if (fromEdition != null && !Array.isArray(fromEdition)) return String(fromEdition)
      }
      return ""
    }
    setMinRank(valueOf("minRank", "min_rank"))
    setMaxRank(valueOf("maxRank", "max_rank"))
    setMaxPerformance(valueOf("maxPerformance", "maxPp"))
  }, [edition])

  const save = useMutation({
    mutationFn: () => {
      const eligibility = {
        minRank: numberOrNull(minRank),
        maxRank: numberOrNull(maxRank),
        maxPp: numberOrNull(maxPerformance),
        maxPerformance: numberOrNull(maxPerformance),
        countries: Array.isArray(edition.countries) ? edition.countries : [],
      }
      return patchEdition(editionId, {
        minRank: eligibility.minRank,
        maxRank: eligibility.maxRank,
        countries: eligibility.countries as string[],
        settings: { ...(asRecord(edition.settings) ?? {}), eligibility },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      onSaved()
    },
    onError: (error) => notify.error(error),
  })

  const open = t("dashboard:eligibility.openShort")

  return (
    <StepForm saving={save.isPending} canSubmit onSubmit={() => save.mutate()} onStateChange={onStateChange}>
      <PropGrid columns={3}>
        <FormField
          label={t("dashboard:eligibility.minRank")}
          description={t("dashboard:eligibility.minRankHint")}
        >
          <NumberStepper
            min={1}
            step={1000}
            placeholder={open}
            aria-label={t("dashboard:eligibility.minRank")}
            value={minRank}
            onChange={setMinRank}
          />
        </FormField>
        <FormField
          label={t("dashboard:eligibility.maxRank")}
          description={t("dashboard:eligibility.maxRankHint")}
        >
          <NumberStepper
            min={1}
            step={1000}
            placeholder={open}
            aria-label={t("dashboard:eligibility.maxRank")}
            value={maxRank}
            onChange={setMaxRank}
          />
        </FormField>
        <FormField label={t("dashboard:settings.maxPp")} description={t("dashboard:eligibility.maxPpHint")}>
          <NumberStepper
            min={0}
            step={100}
            placeholder={open}
            aria-label={t("dashboard:settings.maxPp")}
            value={maxPerformance}
            onChange={setMaxPerformance}
          />
        </FormField>
      </PropGrid>
      <p className="prop-field__note">
        {t("dashboard:eligibility.optionalHint")} {t("dashboard:setupWizard.eligibilityMoreHint")}
      </p>
    </StepForm>
  )
}
