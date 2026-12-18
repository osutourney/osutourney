"use client"

import {
  computeQualifierTopN,
  normalizeEnabledRoundCodes,
  normalizeTeamFormationMode,
  type GroupBypassLike,
} from "@osutourney/contracts"
import { Button, Combobox, Input, Stack, Switch, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { DateTimeField, DateTimeRangeField } from "@/components/datetime-range-field"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { ROUND_CODE_OPTIONS, roundCodeLabel, type RoundCode } from "@/features/competition/round-options"
import { patchEdition, patchEditionMatchRules, patchTournament } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings, readTournamentSettings } from "@/features/settings/config"
import { SettingsGrid, SettingsSwitchRow } from "@/features/settings/settings-card"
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

/** Step 1: Format, team sizing, and timezone. */
export function FormatStep({
  edition,
  tournament,
  editionId,
  tournamentId,
  onSaved,
}: {
  edition: Row
  tournament: Row
  editionId: string
  tournamentId: string
  onSaved: () => void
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
    <Stack spacing="loose">
      <SettingsGrid columns={2}>
        <FormField label={t("dashboard:edition.editionName")}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:edition.shortName")}>
          <Input value={shortName} onChange={(e) => setShortName(e.target.value)} placeholder="OT" />
        </FormField>
        <FormField label={t("dashboard:edition.gamemode")}>
          <EntitySelect
            value={gamemode}
            onValueChange={(next) => next && setGamemode(next)}
            options={[
              { value: "osu", label: "osu!standard" },
              { value: "taiko", label: "osu!taiko" },
              { value: "fruits", label: "osu!catch" },
              { value: "mania", label: "osu!mania" },
            ]}
          />
        </FormField>
        <FormField label={t("dashboard:edition.winCondition")}>
          <EntitySelect
            value={winCondition}
            onValueChange={(next) => next && setWinCondition(next)}
            options={[
              { value: "score_v2", label: "ScoreV2" },
              { value: "score", label: "Score" },
              { value: "accuracy", label: "Accuracy" },
              { value: "combo", label: "Combo" },
            ]}
          />
        </FormField>
        <FormField label={t("dashboard:edition.teamSize")}>
          <Input type="number" min={1} max={8} value={teamSize} onChange={(e) => setTeamSize(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:edition.teamRoster")}>
          <Input type="number" min={1} max={32} value={teamRoster} onChange={(e) => setTeamRoster(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:edition.teamFormation")}>
          <EntitySelect
            value={teamFormationMode}
            onValueChange={(next) => next && setTeamFormationMode(next)}
            options={[
              { value: "players", label: t("dashboard:edition.teamFormationPlayers") },
              { value: "staff", label: t("dashboard:edition.teamFormationStaff") },
            ]}
          />
        </FormField>
        <FormField label={t("dashboard:settings.timezone")}>
          <Combobox
            value={timezone}
            onValueChange={(next) => next && setTimezone(next)}
            options={timezones.map((tz) => ({ value: tz, label: tz }))}
            placeholder="UTC"
          />
        </FormField>
      </SettingsGrid>
      <Toolbar>
        <Button loading={save.isPending} disabled={!name.trim()} onClick={() => save.mutate()}>
          {t("dashboard:setupWizard.saveAndContinue")}
        </Button>
      </Toolbar>
    </Stack>
  )
}

/** Step 2: Match rules defaults. */
export function RulesStep({
  edition,
  editionId,
  divisions,
  onSaved,
}: {
  edition: Row
  editionId: string
  divisions: readonly Row[]
  onSaved: () => void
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

  return (
    <Stack spacing="loose">
      <SettingsGrid columns={2}>
        <FormField label={t("dashboard:rules.format")}>
          <EntitySelect
            value={format}
            onValueChange={(next) => next && setFormat(next)}
            options={[
              { value: "team_match", label: t("dashboard:rules.formatTeam") },
              { value: "qualifier", label: t("dashboard:rules.formatQualifier") },
              { value: "play_all", label: t("dashboard:rules.formatPlayAll") },
            ]}
          />
        </FormField>
        <FormField label={t("dashboard:rules.lineupMode")}>
          <EntitySelect
            value={lineupMode}
            onValueChange={(next) => next && setLineupMode(next)}
            options={[
              { value: "strict", label: t("dashboard:rules.lineupStrict") },
              { value: "flexible", label: t("dashboard:rules.lineupFlexible") },
            ]}
          />
        </FormField>
        <FormField
          label={t("dashboard:rules.bestOf")}
          description={t("dashboard:rules.seriesLengthHint", {
            bestOf: String(Math.max(1, Number(bestOf) || 1)),
            firstTo: String(firstToFromSeries(undefined, Number(bestOf) || 1)),
          })}
        >
          <Input type="number" min={1} step={2} value={bestOf} onChange={(e) => setBestOf(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:rules.bansPerTeam")}>
          <Input type="number" min={0} value={bans} onChange={(e) => setBans(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:rules.protectsPerTeam")}>
          <Input type="number" min={0} value={protects} onChange={(e) => setProtects(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:rules.maxAborts")}>
          <Input type="number" min={0} max={10} value={maxAborts} onChange={(e) => setMaxAborts(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:rules.timeoutsPerTeam")}>
          <Input type="number" min={0} max={5} value={timeouts} onChange={(e) => setTimeouts(e.target.value)} />
        </FormField>
      </SettingsGrid>
      <SettingsSwitchRow
        title={t("dashboard:rules.optionalTb")}
        control={<Switch checked={optionalTb} onCheckedChange={setOptionalTb} aria-label={t("dashboard:rules.optionalTb")} />}
      />
      <SettingsSwitchRow
        title={t("dashboard:ruleExtras.warmups")}
        control={<Switch checked={warmups} onCheckedChange={setWarmups} aria-label={t("dashboard:ruleExtras.warmups")} />}
      />
      {qualSummary.length > 0 ? (
        <Text muted>
          {t("dashboard:rules.topN")}: {qualSummary.map((q) => `${q.name} (${q.topN})`).join(" · ")}
        </Text>
      ) : null}
      <Toolbar>
        <Button loading={save.isPending} onClick={() => save.mutate()}>
          {t("dashboard:setupWizard.saveAndContinue")}
        </Button>
      </Toolbar>
    </Stack>
  )
}

/** Step 3: Schedule, dates, pace, and optional seed bypass. */
export function ScheduleStep({
  edition,
  tournament,
  editionId,
  onSaved,
}: {
  edition: Row
  tournament: Row
  editionId: string
  onSaved: () => void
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
    <Stack spacing="loose">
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
      <SettingsGrid columns={2}>
        <DateTimeField
          label={t("dashboard:edition.startsAt")}
          value={startsAt}
          onChange={setStartsAt}
          empty={rangeLabels.empty}
          min={minDate}
        />
        <FormField label={t("dashboard:structure.pace")}>
          <EntitySelect
            value={pace}
            onValueChange={(next) => setPace(next === "live" ? "live" : "scheduled")}
            options={[
              { value: "scheduled", label: t("dashboard:structure.paceScheduled") },
              { value: "live", label: t("dashboard:structure.paceLive") },
            ]}
          />
        </FormField>
      </SettingsGrid>
      <SettingsSwitchRow
        title={t("dashboard:structure.groupBypassEnabled")}
        description={t("dashboard:structure.groupBypassHint")}
        control={
          <Switch
            checked={bypassEnabled}
            onCheckedChange={setBypassEnabled}
            aria-label={t("dashboard:structure.groupBypass")}
          />
        }
      />
      {bypassEnabled ? (
        <SettingsGrid columns={2}>
          <FormField label={t("dashboard:structure.seedFrom")}>
            <Input type="number" min={1} value={seedFrom} onChange={(e) => setSeedFrom(e.target.value)} />
          </FormField>
          <FormField label={t("dashboard:structure.seedTo")}>
            <Input type="number" min={1} value={seedTo} onChange={(e) => setSeedTo(e.target.value)} />
          </FormField>
          <FormField label={t("dashboard:structure.targetRoundCode")}>
            <EntitySelect
              value={targetRoundCode}
              onValueChange={(next) => next && setTargetRoundCode(next)}
              options={BYPASS_ROUND_CODES.map((code) => ({
                value: code,
                label: roundCodeLabel(code as RoundCode),
              }))}
            />
          </FormField>
        </SettingsGrid>
      ) : null}
      <Toolbar>
        <Button
          loading={save.isPending}
          disabled={!registration.start || !registration.end || !startsAt}
          onClick={() => save.mutate()}
        >
          {t("dashboard:setupWizard.saveAndContinue")}
        </Button>
      </Toolbar>
    </Stack>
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
}: {
  edition: Row
  editionId: string
  onSaved: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const settings = asRecord(edition.settings) ?? {}
  const stored = asRecord(settings.eligibility) ?? {}

  const [minRank, setMinRank] = useState("")
  const [maxRank, setMaxRank] = useState("")
  const [maxPerformance, setMaxPerformance] = useState("")

  useEffect(() => {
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
  }, [edition, stored])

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
        settings: { ...settings, eligibility },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      onSaved()
    },
    onError: (error) => notify.error(error),
  })

  return (
    <Stack spacing="loose">
      <Text muted>{t("dashboard:eligibility.optionalHint")}</Text>
      <SettingsGrid columns={2}>
        <FormField
          label={t("dashboard:eligibility.minRank")}
          description={t("dashboard:eligibility.minRankHint")}
        >
          <Input
            value={minRank}
            onChange={(e) => setMinRank(e.target.value)}
            placeholder={t("dashboard:eligibility.openPlaceholder")}
          />
        </FormField>
        <FormField
          label={t("dashboard:eligibility.maxRank")}
          description={t("dashboard:eligibility.maxRankHint")}
        >
          <Input
            value={maxRank}
            onChange={(e) => setMaxRank(e.target.value)}
            placeholder={t("dashboard:eligibility.openPlaceholder")}
          />
        </FormField>
        <FormField
          label={t("dashboard:settings.maxPp")}
          description={t("dashboard:eligibility.maxPpHint")}
        >
          <Input
            value={maxPerformance}
            onChange={(e) => setMaxPerformance(e.target.value)}
            placeholder={t("dashboard:eligibility.openPlaceholder")}
          />
        </FormField>
      </SettingsGrid>
      <Text muted>{t("dashboard:setupWizard.eligibilityMoreHint")}</Text>
      <Toolbar>
        <Button loading={save.isPending} onClick={() => save.mutate()}>
          {t("dashboard:setupWizard.saveAndContinue")}
        </Button>
        <Button variant="outline" onClick={onSaved}>
          {t("dashboard:setupWizard.skipOpen")}
        </Button>
      </Toolbar>
    </Stack>
  )
}
