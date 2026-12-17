"use client"

import { formatBestOfForRound } from "@osutourney/contracts"
import {
  Button,
  Checkbox,
  EmptyState,
  Input,
  LoadingState,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { DateTimeField } from "@/components/datetime-range-field"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import {
  BroadcastTemplatesFields,
  broadcastDraftFrom,
  broadcastPatchFrom,
  EMPTY_BROADCAST_TEMPLATES,
  type BroadcastTemplatesDraft,
} from "@/components/broadcast-templates-fields"
import { MatchRuleExtras } from "@/components/match-rule-extras"
import { RollOutcomeField } from "@/components/roll-outcome-field"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { listRounds, patchRound } from "@/features/competition/api"
import {
  isLosersRoundCode,
  ROUND_CODE_OPTIONS,
  roundCodeLabel,
  roundFormatForCode,
  roundTypeForCode,
  type RoundCode,
} from "@/features/competition/round-options"
import { getEdition } from "@/features/dashboard/api"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { listMappools } from "@/features/mappool/api"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { QualifierSeedsPanel } from "@/features/stats/qualifier-seeds-panel"
import { asRecord } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { hasRoundRuleOverrides, withoutRoundRules } from "@/lib/round-rules"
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

const text = (value: unknown) => (value == null ? "" : String(value))
const textOr = (value: unknown, fallback: string) => text(value) || fallback

const SEEDING_METHODS = [
  ["cumulative_score", "seedCumulative"],
  ["average_score", "seedAverage"],
  ["sum_of_placements", "seedSumPlacements"],
  ["average_placement", "seedAvgPlacement"],
  ["percent_max", "seedPercentMax"],
  ["percent_difference", "seedPercentDiff"],
  ["z_sum", "seedZSum"],
  ["z_percentile", "seedZPercentile"],
  ["zipf", "seedZipf"],
] as const

export default function RoundDetailPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const { lng, guild_id, tournament_id, edition_id, round_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    round_id: string
  }>()
  const roundsHref = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/rounds`
  const editionIdNum = toEntityId(edition_id)
  useEditionRealtime(edition_id, ["rounds", "divisions"], ["round", "division", "structure"])
  const { modules } = useEditionModules(edition_id, tournament_id)
  const multiDivision = modules.multiDivision !== false

  const rounds = useQuery({ queryKey: ["rounds", edition_id], queryFn: () => listRounds(editionIdNum) })
  const mappools = useQuery({ queryKey: ["mappools", edition_id], queryFn: () => listMappools(edition_id) })
  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const divisions = useQuery({
    queryKey: ["divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const divisionRows = useMemo(() => (divisions.data ?? []) as Row[], [divisions.data])
  const showDivision = multiDivision && divisionRows.length > 1

  const round = useMemo(
    () => ((rounds.data ?? []) as Row[]).find((row) => String(row.id) === round_id) ?? null,
    [rounds.data, round_id],
  )
  const editionSettings = asRecord(edition.data?.settings) ?? {}
  const defaults = asRecord(editionSettings.match_rules ?? editionSettings.matchRules) ?? {}
  const editionTeamSize = Number(
    edition.data?.teamSize ?? edition.data?.team_size ?? defaults.playersPerSide,
  ) || 1
  const isLive = asRecord(editionSettings.structure)?.pace === "live"

  const [enabled, setEnabled] = useState(true)
  const [format, setFormat] = useState("team_match")
  const [code, setCode] = useState("")
  const [type, setType] = useState("")
  const [divisionId, setDivisionId] = useState<string | null>(null)
  const [mappoolId, setMappoolId] = useState<string | null>(null)
  const [statsVisibility, setStatsVisibility] = useState<"private" | "public">("private")
  const [startsAt, setStartsAt] = useState("")
  const [endsAt, setEndsAt] = useState("")

  const [rulesMode, setRulesMode] = useState<"inherit" | "custom">("inherit")
  const [playersPerSide, setPlayersPerSide] = useState("")
  const [lineupMode, setLineupMode] = useState("")
  const [qualPoolRuns, setQualPoolRuns] = useState("")
  const [teamsPerLobby, setTeamsPerLobby] = useState("")
  const [requireFullRoster, setRequireFullRoster] = useState(false)
  const [scoringMode, setScoringMode] = useState("best_game")
  const [seedingMethod, setSeedingMethod] = useState("cumulative_score")
  const [preset, setPreset] = useState("classic")
  const [bestOf, setBestOf] = useState("")
  const [bans, setBans] = useState("")
  const [protects, setProtects] = useState("")
  const [extras, setExtras] = useState<RuleExtras>(EMPTY_RULE_EXTRAS)
  const [broadcast, setBroadcast] = useState<BroadcastTemplatesDraft>(EMPTY_BROADCAST_TEMPLATES)

  useEffect(() => {
    if (!round) return
    const settings = asRecord(round.settings) ?? {}
    const draft = asRecord(settings.draft) ?? {}
    const template = asRecord(defaults.draft) ?? {}
    const roundCode = text(settings.code)
    setEnabled(settings.enabled !== false)
    setFormat(textOr(settings.format, roundCode ? roundFormatForCode(roundCode) : "team_match"))
    setCode(roundCode)
    setType(textOr(settings.type, roundCode ? roundTypeForCode(roundCode) : ""))
    setDivisionId(
      round.division_id != null || round.divisionId != null
        ? text(round.division_id ?? round.divisionId)
        : null,
    )
    // Legacy `hidden` / `staff` (and missing) normalize to private, like the API.
    setStatsVisibility(settings.statsVisibility === "public" ? "public" : "private")
    setMappoolId(
      settings.mappool_id != null || settings.mappoolId != null
        ? text(settings.mappool_id ?? settings.mappoolId)
        : null,
    )
    setStartsAt(text(round.startsAt ?? round.starts_at).slice(0, 16))
    setEndsAt(text(round.endsAt ?? round.ends_at).slice(0, 16))

    setRulesMode(hasRoundRuleOverrides(settings) ? "custom" : "inherit")
    // Empty = inherit edition team size; only seed when this round overrides cupo.
    setPlayersPerSide(text(settings.playersPerSide))
    setLineupMode(text(settings.lineupMode ?? defaults.lineupMode))
    setQualPoolRuns(text(settings.poolAttempts ?? settings.qualPoolRuns ?? defaults.qualPoolRuns))
    setTeamsPerLobby(text(settings.teamsPerLobby))
    setRequireFullRoster(settings.requireFullRosterPerGame === true)
    setScoringMode(textOr(settings.scoringMode, "best_game"))
    setSeedingMethod(textOr(settings.seedingMethod, "cumulative_score"))
    setPreset(textOr(draft.preset ?? template.preset, "classic"))
    setBestOf(
      String(
        bestOfFromFirstTo(
          firstToFromSeries(draft.firstTo ?? template.firstTo, draft.bestOf ?? template.bestOf),
        ),
      ),
    )
    setBans(text(draft.bansPerTeam ?? template.bansPerTeam))
    setProtects(text(draft.protectsPerTeam ?? template.protectsPerTeam))
    setExtras(readRuleExtras(settings, defaults))
    setBroadcast(broadcastDraftFrom(settings))
    // `defaults` is derived from the edition query; re-seed only when the round changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, edition.data])

  const isQualifier = format === "qualifier" || type === "qualifiers"
  const playsAll = format === "qualifier" || format === "play_all"
  const roundSide = String((asRecord(round?.settings) ?? {}).side ?? "")
  const isLosersRound =
    roundSide === "losers" || roundSide === "loser" || isLosersRoundCode(code)

  const save = useMutation({
    mutationFn: async () => {
      if (!round) return
      const previous = asRecord(round.settings) ?? {}
      const baseGeneral = withoutRoundRules(previous)
      delete baseGeneral.mappool_id
      delete baseGeneral.mappoolId
      const general = {
        ...baseGeneral,
        format,
        enabled,
        statsVisibility,
        ...(code ? { code } : {}),
        ...(type ? { type } : {}),
        ...(mappoolId ? { mappool_id: Number(mappoolId) } : {}),
      }
      const extraPatch = applyRuleExtras(previous, extras)
      const broadcastOverride = broadcastPatchFrom(broadcast)
      const overrides = {
        ...(playersPerSide ? { playersPerSide: Number(playersPerSide) } : {}),
        ...(lineupMode ? { lineupMode } : {}),
        ...(playsAll ? { requireFullRosterPerGame: requireFullRoster } : {}),
        ...(playsAll && teamsPerLobby ? { teamsPerLobby: Number(teamsPerLobby) } : {}),
        ...(qualPoolRuns ? { qualPoolRuns: Number(qualPoolRuns) } : {}),
        ...(isQualifier ? { scoringMode, seedingMethod } : {}),
        ...(isQualifier && qualPoolRuns ? { poolAttempts: Number(qualPoolRuns) } : {}),
        draft: {
          ...(asRecord(previous.draft) ?? {}),
          preset,
          ...(bestOf
            ? (() => {
                const firstTo = firstToFromSeries(undefined, Number(bestOf))
                return { firstTo, bestOf: bestOfFromFirstTo(firstTo) }
              })()
            : {}),
          ...(bans ? { bansPerTeam: Number(bans) } : {}),
          ...(protects ? { protectsPerTeam: Number(protects) } : {}),
          ...extraPatch.draft,
        },
        timers: extraPatch.timers,
        mp: extraPatch.mp,
        warmups: extraPatch.warmups,
        ...(extraPatch.rollOutcome ? { rollOutcome: extraPatch.rollOutcome } : {}),
        ...(broadcastOverride ? { broadcast: broadcastOverride } : {}),
      }
      const derivedName =
        isLosersRound || isLosersRoundCode(code)
          ? labelOf(round)
          : code
            ? roundCodeLabel(code as RoundCode)
            : labelOf(round)
      await patchRound(String(round.id), {
        name: derivedName,
        settings: rulesMode === "custom" ? { ...general, ...overrides } : general,
        ...(divisionId ? { division_id: Number(divisionId) } : {}),
        ...(!isLive && startsAt ? { startsAt: new Date(startsAt).toISOString() } : {}),
        ...(!isLive && endsAt ? { endsAt: new Date(endsAt).toISOString() } : {}),
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:structure.roundUpdated"))
      void qc.invalidateQueries({ queryKey: ["rounds", edition_id] })
      void qc.invalidateQueries({ queryKey: ["mappools", edition_id] })
      void qc.invalidateQueries({ queryKey: ["star-summaries", edition_id] })
    },
    onError: (error) => notify.error(error),
  })

  if (rounds.isLoading) return <LoadingState />
  if (!round) {
    return (
      <EditionPageChrome title={t("dashboard:rounds.title")}>
        <EmptyState title={t("dashboard:rounds.notFound")} />
      </EditionPageChrome>
    )
  }

  return (
    <EditionPageChrome
      title={labelOf(round)}
      description={t("dashboard:structure.roundSettingsHint")}
      actions={
        <Toolbar>
          <StatusChip kind="round" status={String(round.status ?? asRecord(round.settings)?.status ?? "pending")} />
          <Button variant="outline" render={<Link href={roundsHref} />}>
            {t("dashboard:common.cancel")}
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            {t("dashboard:structure.saveRoundSettings")}
          </Button>
        </Toolbar>
      }
    >
      <Stack spacing="loose">
        <div className="page-grid page-grid--split">
        <div>
          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:structure.tabGeneral")}</Text>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="loose">
                {showDivision ? (
                  <FormField
                    label={t("dashboard:common.colDivision")}
                    description={t("dashboard:structure.roundDivisionHint")}
                  >
                    <EntitySelect
                      value={divisionId}
                      onValueChange={setDivisionId}
                      options={divisionRows.map((row) => ({
                        value: String(row.id),
                        label: labelOf(row),
                      }))}
                    />
                  </FormField>
                ) : null}
                <Toolbar>
                  <FormField
                    label={t("dashboard:structure.roundCode")}
                    description={
                      isLosersRound
                        ? t("dashboard:structure.losersRoundCodeHint")
                        : t("dashboard:structure.roundCodeHint")
                    }
                  >
                    {isLosersRound ? (
                      <Input value={code || "—"} disabled readOnly />
                    ) : (
                      <EntitySelect
                        value={code || null}
                        onValueChange={(next) => {
                          setCode(next ?? "")
                          if (next) setType(roundTypeForCode(next))
                        }}
                        options={ROUND_CODE_OPTIONS.map((option) => ({
                          value: option,
                          label: roundCodeLabel(option as RoundCode),
                        }))}
                      />
                    )}
                  </FormField>
                  <FormField
                    label={t("dashboard:structure.roundType")}
                    optionsHelp={[
                      {
                        label: t("dashboard:structure.typeQualifiers"),
                        description: t("dashboard:structure.typeHelp.qualifiers"),
                      },
                      {
                        label: t("dashboard:structure.typeGroups"),
                        description: t("dashboard:structure.typeHelp.groups"),
                      },
                      {
                        label: t("dashboard:structure.typeBracket"),
                        description: t("dashboard:structure.typeHelp.bracket"),
                      },
                    ]}
                  >
                    <EntitySelect
                      value={type || null}
                      onValueChange={(next) => setType(next ?? "")}
                      options={[
                        { value: "qualifiers", label: t("dashboard:structure.typeQualifiers") },
                        { value: "groups", label: t("dashboard:structure.typeGroups") },
                        { value: "bracket", label: t("dashboard:structure.typeBracket") },
                      ]}
                    />
                  </FormField>
                  <FormField
                    label={t("dashboard:edition.format")}
                    description={t("dashboard:structure.roundFormatHint")}
                    optionsHelp={[
                      {
                        label: t("dashboard:edition.formatTeamMatch"),
                        description: t("dashboard:rules.formatHelp.team_match"),
                      },
                      {
                        label: t("dashboard:edition.formatQualifier"),
                        description: t("dashboard:rules.formatHelp.qualifier"),
                      },
                      {
                        label: t("dashboard:edition.formatRoundRobin"),
                        description: t("dashboard:rules.formatHelp.play_all"),
                      },
                    ]}
                  >
                    <EntitySelect
                      value={format}
                      onValueChange={(next) => setFormat(next ?? "team_match")}
                      options={[
                        { value: "team_match", label: t("dashboard:edition.formatTeamMatch") },
                        { value: "qualifier", label: t("dashboard:edition.formatQualifier") },
                        { value: "play_all", label: t("dashboard:edition.formatRoundRobin") },
                      ]}
                    />
                  </FormField>
                </Toolbar>
                <Toolbar>
                  <FormField label={t("dashboard:structure.mappool")}>
                    <EntitySelect
                      value={mappoolId}
                      onValueChange={setMappoolId}
                      placeholder={t("dashboard:structure.bindMappool")}
                      options={((mappools.data ?? []) as Row[]).map((row) => ({
                        value: String(row.id),
                        label: labelOf(row),
                      }))}
                    />
                  </FormField>
                  <FormField
                    label={t("dashboard:structure.statsVisibility")}
                    description={t("dashboard:structure.statsVisibilityHint")}
                    optionsHelp={[
                      {
                        label: t("dashboard:structure.visibilityPrivate"),
                        description: t("dashboard:structure.visibilityHelp.private"),
                      },
                      {
                        label: t("dashboard:structure.visibilityPublic"),
                        description: t("dashboard:structure.visibilityHelp.public"),
                      },
                    ]}
                  >
                    <EntitySelect
                      value={statsVisibility}
                      onValueChange={(next) => setStatsVisibility(next === "public" ? "public" : "private")}
                      options={[
                        { value: "private", label: t("dashboard:structure.visibilityPrivate") },
                        { value: "public", label: t("dashboard:structure.visibilityPublic") },
                      ]}
                    />
                  </FormField>
                  <label className="discord-setup-editor__row" style={{ border: "none", padding: 0 }}>
                    <Checkbox checked={enabled} onCheckedChange={(checked) => setEnabled(checked === true)} />
                    <Text>{t("dashboard:structure.roundEnabled")}</Text>
                  </label>
                </Toolbar>
                <Toolbar>
                  <DateTimeField
                    label={t("dashboard:structure.startsAt")}
                    value={startsAt}
                    disabled={isLive}
                    onChange={setStartsAt}
                    empty={t("common.pickDateTime")}
                  />
                  <DateTimeField
                    label={t("dashboard:structure.endsAt")}
                    value={endsAt}
                    disabled={isLive}
                    onChange={setEndsAt}
                    empty={t("common.pickDateTime")}
                  />
                  {isLive ? <Text muted>{t("dashboard:structure.liveDatesDisabled")}</Text> : null}
                </Toolbar>
              </Stack>
            </Panel.Body>
          </Panel>
        </div>

        <div>
          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:rounds.tabRules")}</Text>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="loose">
                <FormField
                  label={t("dashboard:rounds.rulesMode")}
                  description={t("dashboard:rounds.rulesModeHint")}
                  optionsHelp={[
                    {
                      label: t("dashboard:rounds.rulesInherit"),
                      description: t("dashboard:structure.rulesModeHelp.inherit"),
                    },
                    {
                      label: t("dashboard:rounds.rulesCustomize"),
                      description: t("dashboard:structure.rulesModeHelp.custom"),
                    },
                  ]}
                >
                  <EntitySelect
                    value={rulesMode}
                    onValueChange={(next) => setRulesMode(next === "custom" ? "custom" : "inherit")}
                    options={[
                      { value: "inherit", label: t("dashboard:rounds.rulesInherit") },
                      { value: "custom", label: t("dashboard:rounds.rulesCustomize") },
                    ]}
                  />
                </FormField>

                {rulesMode === "inherit" ? (
                  <Text muted>
                    {t("dashboard:rounds.rulesInherited", {
                      bestOf: formatBestOfForRound(null, edition.data?.settings),
                      players: String(editionTeamSize),
                      lineup: text(defaults.lineupMode) || "—",
                    })}
                  </Text>
                ) : (
                  <Stack spacing="loose">
                    <Toolbar>
                      <FormField
                        label={t("dashboard:edition.playersPerSide")}
                        description={t("dashboard:rules.playersPerSideInheritHint", {
                          teamSize: String(editionTeamSize),
                        })}
                      >
                        <Input
                          type="number"
                          min={1}
                          max={8}
                          value={playersPerSide}
                          placeholder={String(editionTeamSize)}
                          onChange={(e) => setPlayersPerSide(e.target.value)}
                        />
                      </FormField>
                      <FormField
                        label={t("dashboard:edition.lineup")}
                        description={t("dashboard:rules.lineupModeHint")}
                        optionsHelp={[
                          {
                            label: t("dashboard:rules.lineupStrict"),
                            description: t("dashboard:rules.lineupHelp.strict"),
                          },
                          {
                            label: t("dashboard:rules.lineupFlexible"),
                            description: t("dashboard:rules.lineupHelp.flexible"),
                          },
                        ]}
                      >
                        <EntitySelect
                          value={lineupMode || null}
                          onValueChange={(next) => setLineupMode(next ?? "")}
                          options={[
                            { value: "strict", label: t("dashboard:rules.lineupStrict") },
                            { value: "flexible", label: t("dashboard:rules.lineupFlexible") },
                          ]}
                        />
                      </FormField>
                      {playsAll || isQualifier ? (
                        <FormField
                          label={
                            isQualifier
                              ? t("dashboard:structure.poolAttempts")
                              : t("dashboard:edition.qualPoolRuns")
                          }
                          description={t("dashboard:rules.qualPoolRunsHint")}
                        >
                          <Input
                            type="number"
                            min={1}
                            max={20}
                            value={qualPoolRuns}
                            onChange={(e) => setQualPoolRuns(e.target.value)}
                          />
                        </FormField>
                      ) : null}
                      {playsAll ? (
                        <>
                          <FormField label={t("dashboard:structure.teamsPerLobby")}>
                            <Input value={teamsPerLobby} onChange={(e) => setTeamsPerLobby(e.target.value)} />
                          </FormField>
                          <label className="discord-setup-editor__row" style={{ border: "none", padding: 0 }}>
                            <Checkbox
                              checked={requireFullRoster}
                              onCheckedChange={(checked) => setRequireFullRoster(checked === true)}
                            />
                            <Text>{t("dashboard:structure.requireFullRoster")}</Text>
                          </label>
                        </>
                      ) : null}
                    </Toolbar>

                    {isQualifier ? (
                      <Toolbar>
                        <FormField
                          label={t("dashboard:structure.scoringMode")}
                          optionsHelp={[
                            {
                              label: t("dashboard:structure.scoreBestGame"),
                              description: t("dashboard:structure.scoreHelp.best_game"),
                            },
                            {
                              label: t("dashboard:structure.scoreSum"),
                              description: t("dashboard:structure.scoreHelp.sum"),
                            },
                            {
                              label: t("dashboard:structure.scoreAverage"),
                              description: t("dashboard:structure.scoreHelp.average"),
                            },
                          ]}
                        >
                          <EntitySelect
                            value={scoringMode}
                            onValueChange={(next) => setScoringMode(next ?? "best_game")}
                            options={[
                              { value: "best_game", label: t("dashboard:structure.scoreBestGame") },
                              { value: "sum", label: t("dashboard:structure.scoreSum") },
                              { value: "average", label: t("dashboard:structure.scoreAverage") },
                            ]}
                          />
                        </FormField>
                        <FormField
                          label={t("dashboard:structure.seedingMethod")}
                          description={t("dashboard:structure.seedingMethodHint")}
                        >
                          <EntitySelect
                            value={seedingMethod}
                            onValueChange={(next) => setSeedingMethod(next ?? "cumulative_score")}
                            options={SEEDING_METHODS.map(([value, key]) => ({
                              value,
                              label: t(`dashboard:structure.${key}`),
                            }))}
                          />
                        </FormField>
                      </Toolbar>
                    ) : null}

                    <Text style={{ fontWeight: 600 }}>{t("dashboard:structure.tabDraft")}</Text>
                    <Toolbar>
                      <FormField
                        label={t("dashboard:structure.draftPreset")}
                        optionsHelp={[
                          {
                            label: t("dashboard:structure.draftClassic"),
                            description: t("dashboard:structure.draftPresetHelp.classic"),
                          },
                          {
                            label: t("dashboard:structure.draftCustom"),
                            description: t("dashboard:structure.draftPresetHelp.custom"),
                          },
                        ]}
                      >
                        <EntitySelect
                          value={preset}
                          onValueChange={(next) => setPreset(next ?? "classic")}
                          options={[
                            { value: "classic", label: t("dashboard:structure.draftClassic") },
                            { value: "custom", label: t("dashboard:structure.draftCustom") },
                          ]}
                        />
                      </FormField>
                      <FormField
                        label={t("dashboard:structure.draftBestOf")}
                        description={t("dashboard:rules.seriesLengthHint", {
                          bestOf: String(Math.max(1, Number(bestOf) || 1)),
                          firstTo: String(firstToFromSeries(undefined, Number(bestOf) || 1)),
                        })}
                      >
                        <Input type="number" min={1} step={2} value={bestOf} onChange={(e) => setBestOf(e.target.value)} />
                      </FormField>
                      <FormField
                        label={t("dashboard:structure.draftBans")}
                        description={t("dashboard:rules.bansHint")}
                      >
                        <Input
                          value={bans}
                          onChange={(e) => {
                            const next = e.target.value
                            setBans(next)
                            setExtras((current) => ({
                              ...current,
                              rollOutcome: coerceRollOutcome(
                                current.rollOutcome,
                                rollOutcomesForDraft(Number(next) || 0, Number(protects) || 0),
                              ),
                            }))
                          }}
                        />
                      </FormField>
                      <FormField
                        label={t("dashboard:structure.draftProtects")}
                        description={t("dashboard:rules.protectsHint")}
                      >
                        <Input
                          value={protects}
                          onChange={(e) => {
                            const next = e.target.value
                            setProtects(next)
                            setExtras((current) => ({
                              ...current,
                              rollOutcome: coerceRollOutcome(
                                current.rollOutcome,
                                rollOutcomesForDraft(Number(bans) || 0, Number(next) || 0),
                              ),
                            }))
                          }}
                        />
                      </FormField>
                      <RollOutcomeField
                        bansPerTeam={Number(bans) || 0}
                        protectsPerTeam={Number(protects) || 0}
                        value={extras.rollOutcome}
                        onChange={(rollOutcome) => setExtras((current) => ({ ...current, rollOutcome }))}
                      />
                    </Toolbar>
                    <MatchRuleExtras value={extras} onChange={setExtras} withRollOutcome={false} />
                    <Text style={{ fontWeight: 600 }}>{t("dashboard:broadcastTemplates.title")}</Text>
                    <Text muted>{t("dashboard:broadcastTemplates.hint")}</Text>
                    <BroadcastTemplatesFields
                      value={broadcast}
                      onChange={setBroadcast}
                      inheritHint
                    />
                  </Stack>
                )}
              </Stack>
            </Panel.Body>
          </Panel>
        </div>
        </div>
        {isQualifier ? <QualifierSeedsPanel editionId={editionIdNum} fixedRoundId={toEntityId(round_id)} /> : null}
      </Stack>
    </EditionPageChrome>
  )
}
