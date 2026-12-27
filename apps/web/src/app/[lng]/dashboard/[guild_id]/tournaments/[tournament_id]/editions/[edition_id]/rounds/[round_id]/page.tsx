"use client"

import { formatBestOfForRound, readRosterRules } from "@osutourney/contracts"
import {
  EmptyState,
  Input,
  LoadingState,
  NumberStepper,
  PropGrid,
  PropSwitch,
  Section,
  Segmented,
  Stack,
} from "@osutourney/ui"
import {
  IconLock,
  IconSitemap,
  IconTable,
  IconTargetArrow,
  IconWorld,
} from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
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
import { sameDraft, SettingsSaveBar } from "@/features/settings/settings-card"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { useEditionTimezone } from "@/features/dashboard/use-edition-timezone"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { listMappools } from "@/features/mappool/api"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { QualifierSeedsPanel } from "@/features/stats/qualifier-seeds-panel"
import { asRecord } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { hasRoundRuleOverrides, withoutRoundRules } from "@/lib/round-rules"
import { fromTimezoneInputValue, toTimezoneInputValue } from "@/lib/tournament-timezone"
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
  const { tournament_id, edition_id, round_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    round_id: string
  }>()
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

  const timezone = useEditionTimezone(edition_id)
  const baseline = useMemo(() => (round ? roundDraftFrom(round, defaults, timezone) : null),
    // `defaults` is derived from the edition query; re-seed when the round or the edition changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [round, edition.data, timezone])
  const [form, setForm] = useState<RoundDraft>(EMPTY_ROUND_DRAFT)
  useEffect(() => {
    if (baseline) setForm(baseline)
  }, [baseline])
  const patch = (partial: Partial<RoundDraft>) => setForm((current) => ({ ...current, ...partial }))
  const dirty = baseline != null && !sameDraft(form, baseline)
  const {
    enabled,
    format,
    code,
    type,
    divisionId,
    mappoolId,
    statsVisibility,
    startsAt,
    endsAt,
    rulesMode,
    playersPerSide,
    lineupMode,
    qualPoolRuns,
    teamsPerLobby,
    requireFullRoster,
    scoringMode,
    seedingMethod,
    preset,
    bestOf,
    bans,
    protects,
    extras,
    broadcast,
    followsStage,
  } = form
  const setDraftCount = (partial: Partial<Pick<RoundDraft, "bans" | "protects">>) =>
    setForm((current) => {
      const next = { ...current, ...partial }
      return {
        ...next,
        extras: {
          ...next.extras,
          rollOutcome: coerceRollOutcome(
            next.extras.rollOutcome,
            rollOutcomesForDraft(Number(next.bans) || 0, Number(next.protects) || 0),
          ),
        },
      }
    })

  const isQualifier = format === "qualifier" || type === "qualifiers"
  const playsAll = format === "qualifier" || format === "play_all"
  const roundSide = String((asRecord(round?.settings) ?? {}).side ?? "")
  const isLosersRound =
    roundSide === "losers" || roundSide === "loser" || isLosersRoundCode(code)
  const stageCode = text(asRecord(round?.settings)?.stageCode)
  /** Mappool, dates and rules are copied from the winners stage by the server. */
  const inheritsStage = stageCode !== "" && followsStage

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
        ...(stageCode ? { stageOverride: !followsStage } : {}),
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
        // Only what changed: an emptied date is removed.
        ...(!isLive && startsAt !== baseline?.startsAt
          ? { startsAt: fromTimezoneInputValue(startsAt, timezone) }
          : {}),
        ...(!isLive && endsAt !== baseline?.endsAt
          ? { endsAt: fromTimezoneInputValue(endsAt, timezone) }
          : {}),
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

  const statusChip = (
    <StatusChip kind="round" status={String(round.status ?? asRecord(round.settings)?.status ?? "pending")} />
  )

  return (
    <EditionPageChrome title={labelOf(round)} description={t("dashboard:structure.roundSettingsHint")} actions={statusChip}>
      <Stack>
        <div className="page-grid page-grid--split">
          <Stack>
            <Section title={t("dashboard:structure.tabGeneral")}>
              <PropGrid columns={2}>
                {showDivision ? (
                  <FormField
                    className="prop-field--span-full"
                    label={t("dashboard:common.colDivision")}
                    description={t("dashboard:structure.roundDivisionHint")}
                  >
                    <EntitySelect
                      value={divisionId}
                      onValueChange={(next) => patch({ divisionId: next })}
                      options={divisionRows.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
                    />
                  </FormField>
                ) : null}
                <FormField
                  label={t("dashboard:structure.roundCode")}
                  description={
                    isLosersRound
                      ? t("dashboard:structure.losersRoundCodeHint")
                      : t("dashboard:structure.roundCodeHint")
                  }
                >
                  {isLosersRound ? (
                    <Input value={code || "—"} disabled readOnly aria-label={t("dashboard:structure.roundCode")} />
                  ) : (
                    <EntitySelect
                      value={code || null}
                      onValueChange={(next) =>
                        patch(next ? { code: next, type: roundTypeForCode(next) } : { code: "" })
                      }
                      options={ROUND_CODE_OPTIONS.map((option) => ({
                        value: option,
                        label: roundCodeLabel(option as RoundCode),
                      }))}
                    />
                  )}
                </FormField>
                {stageCode ? (
                  <PropSwitch
                    label={t("dashboard:structure.followsStage", { stage: roundCodeLabel(stageCode as RoundCode) })}
                    hint={t("dashboard:structure.followsStageHint")}
                    checked={followsStage}
                    onCheckedChange={(next) => patch({ followsStage: next })}
                  />
                ) : null}
                <FormField label={t("dashboard:structure.mappool")}>
                  <EntitySelect
                    value={mappoolId}
                    disabled={inheritsStage}
                    onValueChange={(next) => patch({ mappoolId: next })}
                    placeholder={t("dashboard:structure.bindMappool")}
                    options={((mappools.data ?? []) as Row[]).map((row) => ({
                      value: String(row.id),
                      label: labelOf(row),
                    }))}
                  />
                </FormField>
                <FormField
                  className="prop-field--span-full"
                  label={t("dashboard:structure.roundType")}
                  optionsHelp={[
                    { label: t("dashboard:structure.typeQualifiers"), description: t("dashboard:structure.typeHelp.qualifiers") },
                    { label: t("dashboard:structure.typeGroups"), description: t("dashboard:structure.typeHelp.groups") },
                    { label: t("dashboard:structure.typeBracket"), description: t("dashboard:structure.typeHelp.bracket") },
                  ]}
                >
                  <Segmented
                    block
                    aria-label={t("dashboard:structure.roundType")}
                    value={type}
                    onValueChange={(next) => patch({ type: next })}
                    options={[
                      { value: "qualifiers", label: t("dashboard:structure.typeQualifiers"), icon: <IconTargetArrow size={16} /> },
                      { value: "groups", label: t("dashboard:structure.typeGroups"), icon: <IconTable size={16} /> },
                      { value: "bracket", label: t("dashboard:structure.typeBracket"), icon: <IconSitemap size={16} /> },
                    ]}
                  />
                </FormField>
                <FormField
                  className="prop-field--span-full"
                  label={t("dashboard:edition.format")}
                  description={t("dashboard:structure.roundFormatHint")}
                  optionsHelp={[
                    { label: t("dashboard:edition.formatTeamMatch"), description: t("dashboard:rules.formatHelp.team_match") },
                    { label: t("dashboard:edition.formatQualifier"), description: t("dashboard:rules.formatHelp.qualifier") },
                    { label: t("dashboard:edition.formatRoundRobin"), description: t("dashboard:rules.formatHelp.play_all") },
                  ]}
                >
                  <Segmented
                    block
                    aria-label={t("dashboard:edition.format")}
                    value={format}
                    onValueChange={(next) => patch({ format: next })}
                    options={[
                      { value: "team_match", label: t("dashboard:edition.formatTeamMatch") },
                      { value: "qualifier", label: t("dashboard:edition.formatQualifier") },
                      { value: "play_all", label: t("dashboard:edition.formatRoundRobin") },
                    ]}
                  />
                </FormField>
                <FormField
                  label={t("dashboard:structure.statsVisibility")}
                  description={t("dashboard:structure.statsVisibilityHint")}
                  optionsHelp={[
                    { label: t("dashboard:structure.visibilityPrivate"), description: t("dashboard:structure.visibilityHelp.private") },
                    { label: t("dashboard:structure.visibilityPublic"), description: t("dashboard:structure.visibilityHelp.public") },
                  ]}
                >
                  <Segmented
                    aria-label={t("dashboard:structure.statsVisibility")}
                    value={statsVisibility}
                    onValueChange={(next) => patch({ statsVisibility: next })}
                    options={[
                      { value: "private", label: t("dashboard:structure.visibilityPrivate"), icon: <IconLock size={16} /> },
                      { value: "public", label: t("dashboard:structure.visibilityPublic"), icon: <IconWorld size={16} /> },
                    ]}
                  />
                </FormField>
                <PropSwitch
                  label={t("dashboard:structure.roundEnabled")}
                  checked={enabled}
                  onCheckedChange={(next) => patch({ enabled: next })}
                />
              </PropGrid>
            </Section>

            <Section
              title={t("dashboard:settings.sectionDates")}
              hint={isLive ? t("dashboard:structure.liveDatesDisabled") : undefined}
            >
              <PropGrid columns={2}>
                <DateTimeField
                  label={t("dashboard:structure.startsAt")}
                  value={startsAt}
                  disabled={isLive || inheritsStage}
                  onChange={(next) => patch({ startsAt: next })}
                  empty={t("common.pickDateTime")}
                />
                <DateTimeField
                  label={t("dashboard:structure.endsAt")}
                  value={endsAt}
                  disabled={isLive || inheritsStage}
                  onChange={(next) => patch({ endsAt: next })}
                  empty={t("common.pickDateTime")}
                />
              </PropGrid>
            </Section>
          </Stack>

          <Stack>
            <Section title={t("dashboard:rounds.tabRules")} hint={t("dashboard:rounds.rulesModeHint")}>
              <FormField
                label={t("dashboard:rounds.rulesMode")}
                optionsHelp={[
                  { label: t("dashboard:rounds.rulesInherit"), description: t("dashboard:structure.rulesModeHelp.inherit") },
                  { label: t("dashboard:rounds.rulesCustomize"), description: t("dashboard:structure.rulesModeHelp.custom") },
                ]}
                note={
                  rulesMode === "inherit"
                    ? t("dashboard:rounds.rulesInherited", {
                        bestOf: formatBestOfForRound(null, edition.data?.settings),
                        players: String(editionTeamSize),
                        lineup: text(defaults.lineupMode) || "—",
                      })
                    : undefined
                }
              >
                <Segmented
                  block
                  aria-label={t("dashboard:rounds.rulesMode")}
                  value={rulesMode}
                  onValueChange={(next) => patch({ rulesMode: next })}
                  options={[
                    { value: "inherit", label: t("dashboard:rounds.rulesInheritShort") },
                    { value: "custom", label: t("dashboard:rounds.rulesCustomShort") },
                  ]}
                />
              </FormField>
            </Section>

            {rulesMode === "custom" ? (
              <>
                <Section title={t("dashboard:rounds.sectionLobby")}>
                  <PropGrid columns={3}>
                    <FormField
                      label={t("dashboard:edition.playersPerSide")}
                      description={t("dashboard:rules.playersPerSideInheritHint", { teamSize: String(editionTeamSize) })}
                    >
                      <NumberStepper
                        min={1}
                        max={8}
                        placeholder={String(editionTeamSize)}
                        aria-label={t("dashboard:edition.playersPerSide")}
                        value={playersPerSide}
                        onChange={(next) => patch({ playersPerSide: next })}
                      />
                    </FormField>
                    {playsAll || isQualifier ? (
                      <FormField
                        label={isQualifier ? t("dashboard:structure.poolAttempts") : t("dashboard:edition.qualPoolRuns")}
                        description={t("dashboard:rules.qualPoolRunsHint")}
                      >
                        <NumberStepper
                          min={1}
                          max={20}
                          aria-label={isQualifier ? t("dashboard:structure.poolAttempts") : t("dashboard:edition.qualPoolRuns")}
                          value={qualPoolRuns}
                          onChange={(next) => patch({ qualPoolRuns: next })}
                        />
                      </FormField>
                    ) : null}
                    {playsAll ? (
                      <FormField label={t("dashboard:structure.teamsPerLobby")}>
                        <NumberStepper
                          min={2}
                          max={16}
                          aria-label={t("dashboard:structure.teamsPerLobby")}
                          value={teamsPerLobby}
                          onChange={(next) => patch({ teamsPerLobby: next })}
                        />
                      </FormField>
                    ) : null}
                    <FormField
                      className="prop-field--span-full"
                      label={t("dashboard:edition.lineup")}
                      description={t("dashboard:rules.lineupModeHint")}
                      optionsHelp={[
                        { label: t("dashboard:rules.lineupStrict"), description: t("dashboard:rules.lineupHelp.strict") },
                        { label: t("dashboard:rules.lineupFlexible"), description: t("dashboard:rules.lineupHelp.flexible") },
                      ]}
                    >
                      <Segmented
                        aria-label={t("dashboard:edition.lineup")}
                        value={lineupMode || "strict"}
                        onValueChange={(next) => patch({ lineupMode: next })}
                        options={[
                          { value: "strict", label: t("dashboard:rules.lineupStrict") },
                          { value: "flexible", label: t("dashboard:rules.lineupFlexible") },
                        ]}
                      />
                    </FormField>
                    {playsAll ? (
                      <PropSwitch
                        span="full"
                        label={t("dashboard:structure.requireFullRoster")}
                        checked={requireFullRoster}
                        onCheckedChange={(next) => patch({ requireFullRoster: next })}
                      />
                    ) : null}
                  </PropGrid>
                </Section>

                {isQualifier ? (
                  <Section title={t("dashboard:rounds.sectionQualifier")}>
                    <PropGrid columns={2}>
                      <FormField
                        className="prop-field--span-full"
                        label={t("dashboard:structure.scoringMode")}
                        optionsHelp={[
                          { label: t("dashboard:structure.scoreBestGame"), description: t("dashboard:structure.scoreHelp.best_game") },
                          { label: t("dashboard:structure.scoreSum"), description: t("dashboard:structure.scoreHelp.sum") },
                          { label: t("dashboard:structure.scoreAverage"), description: t("dashboard:structure.scoreHelp.average") },
                        ]}
                      >
                        <Segmented
                          aria-label={t("dashboard:structure.scoringMode")}
                          value={scoringMode}
                          onValueChange={(next) => patch({ scoringMode: next })}
                          options={[
                            { value: "best_game", label: t("dashboard:structure.scoreBestGame") },
                            { value: "sum", label: t("dashboard:structure.scoreSum") },
                            { value: "average", label: t("dashboard:structure.scoreAverage") },
                          ]}
                        />
                      </FormField>
                      <FormField
                        className="prop-field--span-full"
                        label={t("dashboard:structure.seedingMethod")}
                        description={t("dashboard:structure.seedingMethodHint")}
                      >
                        <EntitySelect
                          value={seedingMethod}
                          onValueChange={(next) => patch({ seedingMethod: next ?? "cumulative_score" })}
                          options={SEEDING_METHODS.map(([value, key]) => ({
                            value,
                            label: t(`dashboard:structure.${key}`),
                          }))}
                        />
                      </FormField>
                    </PropGrid>
                  </Section>
                ) : null}

                <Section title={t("dashboard:structure.tabDraft")}>
                  <PropGrid columns={3}>
                    <FormField
                      label={t("dashboard:structure.draftBestOf")}
                      description={t("dashboard:rules.bestOfHint")}
                      note={t("dashboard:rules.seriesLengthHint", {
                        bestOf: String(Math.max(1, Number(bestOf) || 1)),
                        firstTo: String(firstToFromSeries(undefined, Number(bestOf) || 1)),
                      })}
                    >
                      <NumberStepper
                        min={1}
                        max={25}
                        step={2}
                        aria-label={t("dashboard:structure.draftBestOf")}
                        value={bestOf}
                        onChange={(next) => patch({ bestOf: next })}
                      />
                    </FormField>
                    <FormField label={t("dashboard:structure.draftBans")} description={t("dashboard:rules.bansHint")}>
                      <NumberStepper
                        min={0}
                        max={10}
                        aria-label={t("dashboard:structure.draftBans")}
                        value={bans}
                        onChange={(next) => setDraftCount({ bans: next })}
                      />
                    </FormField>
                    <FormField label={t("dashboard:structure.draftProtects")} description={t("dashboard:rules.protectsHint")}>
                      <NumberStepper
                        min={0}
                        max={10}
                        aria-label={t("dashboard:structure.draftProtects")}
                        value={protects}
                        onChange={(next) => setDraftCount({ protects: next })}
                      />
                    </FormField>
                    <FormField
                      label={t("dashboard:structure.draftPreset")}
                      optionsHelp={[
                        { label: t("dashboard:structure.draftClassic"), description: t("dashboard:structure.draftPresetHelp.classic") },
                        { label: t("dashboard:structure.draftCustom"), description: t("dashboard:structure.draftPresetHelp.custom") },
                      ]}
                    >
                      <Segmented
                        aria-label={t("dashboard:structure.draftPreset")}
                        value={preset}
                        onValueChange={(next) => patch({ preset: next })}
                        options={[
                          { value: "classic", label: t("dashboard:structure.draftClassic") },
                          { value: "custom", label: t("dashboard:structure.draftCustom") },
                        ]}
                      />
                    </FormField>
                    <div className="prop-field--span-2">
                      <RollOutcomeField
                        bansPerTeam={Number(bans) || 0}
                        protectsPerTeam={Number(protects) || 0}
                        value={extras.rollOutcome}
                        onChange={(rollOutcome) => patch({ extras: { ...extras, rollOutcome } })}
                      />
                    </div>
                  </PropGrid>
                </Section>

                <Section title={t("dashboard:rules.sectionMore")} collapsible defaultOpen={false}>
                  <MatchRuleExtras
                    value={extras}
                    onChange={(next) => patch({ extras: next })}
                    withRollOutcome={false}
                    tiers={(readRosterRules(editionSettings)?.tiers ?? []).map((tier) => tier.name)}
                  />
                </Section>

                <Section
                  title={t("dashboard:broadcastTemplates.title")}
                  hint={t("dashboard:broadcastTemplates.hint")}
                  collapsible
                  defaultOpen={false}
                >
                  <BroadcastTemplatesFields value={broadcast} onChange={(next) => patch({ broadcast: next })} inheritHint />
                </Section>
              </>
            ) : null}
          </Stack>
        </div>
        {isQualifier ? <QualifierSeedsPanel editionId={editionIdNum} fixedRoundId={toEntityId(round_id)} /> : null}
        <SettingsSaveBar
          dirty={dirty}
          saving={save.isPending}
          onSave={() => save.mutate()}
          onDiscard={() => baseline && setForm(baseline)}
        />
      </Stack>
    </EditionPageChrome>
  )
}

type RoundDraft = {
  enabled: boolean
  format: string
  code: string
  type: string
  divisionId: string | null
  mappoolId: string | null
  statsVisibility: "private" | "public"
  startsAt: string
  endsAt: string
  rulesMode: "inherit" | "custom"
  playersPerSide: string
  lineupMode: string
  qualPoolRuns: string
  teamsPerLobby: string
  requireFullRoster: boolean
  scoringMode: string
  seedingMethod: string
  preset: string
  bestOf: string
  bans: string
  protects: string
  extras: RuleExtras
  broadcast: BroadcastTemplatesDraft
  /** Losers rounds: same mappool, dates and rules as their winners stage. */
  followsStage: boolean
}

const EMPTY_ROUND_DRAFT: RoundDraft = {
  enabled: true,
  format: "team_match",
  code: "",
  type: "",
  divisionId: null,
  mappoolId: null,
  statsVisibility: "private",
  startsAt: "",
  endsAt: "",
  rulesMode: "inherit",
  playersPerSide: "",
  lineupMode: "",
  qualPoolRuns: "",
  teamsPerLobby: "",
  requireFullRoster: false,
  scoringMode: "best_game",
  seedingMethod: "cumulative_score",
  preset: "classic",
  bestOf: "",
  bans: "",
  protects: "",
  extras: EMPTY_RULE_EXTRAS,
  broadcast: EMPTY_BROADCAST_TEMPLATES,
  followsStage: false,
}

/** Editable draft of a round: its own settings, falling back to the edition defaults. */
function roundDraftFrom(round: Row, defaults: Row, timezone: string): RoundDraft {
  const settings = asRecord(round.settings) ?? {}
  const draft = asRecord(settings.draft) ?? {}
  const template = asRecord(defaults.draft) ?? {}
  const roundCode = text(settings.code)
  return {
    enabled: settings.enabled !== false,
    format: textOr(settings.format, roundCode ? roundFormatForCode(roundCode) : "team_match"),
    code: roundCode,
    type: textOr(settings.type, roundCode ? roundTypeForCode(roundCode) : ""),
    divisionId:
      round.division_id != null || round.divisionId != null ? text(round.division_id ?? round.divisionId) : null,
    // Legacy `hidden` / `staff` (and missing) normalize to private, like the API.
    statsVisibility: settings.statsVisibility === "public" ? "public" : "private",
    mappoolId:
      settings.mappool_id != null || settings.mappoolId != null ? text(settings.mappool_id ?? settings.mappoolId) : null,
    startsAt: toTimezoneInputValue(text(round.startsAt ?? round.starts_at), timezone),
    endsAt: toTimezoneInputValue(text(round.endsAt ?? round.ends_at), timezone),
    rulesMode: hasRoundRuleOverrides(settings) ? "custom" : "inherit",
    // Empty = inherit edition team size; only seed when this round overrides cupo.
    playersPerSide: text(settings.playersPerSide),
    lineupMode: text(settings.lineupMode ?? defaults.lineupMode),
    qualPoolRuns: text(settings.poolAttempts ?? settings.qualPoolRuns ?? defaults.qualPoolRuns),
    teamsPerLobby: text(settings.teamsPerLobby),
    requireFullRoster: settings.requireFullRosterPerGame === true,
    scoringMode: textOr(settings.scoringMode, "best_game"),
    seedingMethod: textOr(settings.seedingMethod, "cumulative_score"),
    preset: textOr(draft.preset ?? template.preset, "classic"),
    bestOf: String(
      bestOfFromFirstTo(firstToFromSeries(draft.firstTo ?? template.firstTo, draft.bestOf ?? template.bestOf)),
    ),
    bans: text(draft.bansPerTeam ?? template.bansPerTeam),
    protects: text(draft.protectsPerTeam ?? template.protectsPerTeam),
    extras: readRuleExtras(settings, defaults),
    broadcast: broadcastDraftFrom(settings),
    followsStage: settings.stageCode != null && settings.stageOverride !== true,
  }
}
