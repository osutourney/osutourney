"use client"

import { rowsOf } from '@/lib/paged-list'
import { formatBestOfForRound } from '@osutourney/contracts';
import { EmptyState, LoadingState, Section, Segmented, Stack } from '@osutourney/ui';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { FormField } from "@/components/form-field"
import { broadcastDraftFrom, broadcastPatchFrom, EMPTY_BROADCAST_TEMPLATES } from '@/components/broadcast-templates-fields';
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { listRounds, patchRound } from "@/features/competition/api"
import {
  isLosersRoundCode,
  roundCodeLabel,
  roundFormatForCode,
  roundTypeForCode,
  type RoundCode,
} from '@/features/competition/round-options';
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
} from '@/lib/rule-extras';
import type { Row, RoundDraft } from '../../../../../../../../../../features/rounds/round-draft';
import { RoundSetupColumn } from '../../../../../../../../../../features/rounds/round-setup-column';
import { RoundRulesSections } from '../../../../../../../../../../features/rounds/round-rules-sections';

const text = (value: unknown) => (value == null ? "" : String(value))
const textOr = (value: unknown, fallback: string) => text(value) || fallback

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
    () => (rowsOf(rounds.data)).find((row) => String(row.id) === round_id) ?? null,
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
    <StatusChip kind="round" status={String(asRecord(round.settings)?.status ?? "pending")} />
  )

  return (
    <EditionPageChrome title={labelOf(round)} description={t("dashboard:structure.roundSettingsHint")} actions={statusChip}>
      <Stack>
        <div className="page-grid page-grid--split">
          <RoundSetupColumn
            t={t}
            showDivision={showDivision}
            divisionId={divisionId}
            patch={patch}
            divisionRows={divisionRows}
            isLosersRound={isLosersRound}
            code={code}
            stageCode={stageCode}
            followsStage={followsStage}
            mappoolId={mappoolId}
            inheritsStage={inheritsStage}
            mappools={mappools}
            type={type}
            format={format}
            statsVisibility={statsVisibility}
            enabled={enabled}
            isLive={isLive}
            startsAt={startsAt}
            endsAt={endsAt}
          />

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
              <RoundRulesSections
                t={t}
                editionTeamSize={editionTeamSize}
                playersPerSide={playersPerSide}
                patch={patch}
                playsAll={playsAll}
                isQualifier={isQualifier}
                qualPoolRuns={qualPoolRuns}
                teamsPerLobby={teamsPerLobby}
                lineupMode={lineupMode}
                requireFullRoster={requireFullRoster}
                scoringMode={scoringMode}
                seedingMethod={seedingMethod}
                bestOf={bestOf}
                bans={bans}
                setDraftCount={setDraftCount}
                protects={protects}
                preset={preset}
                extras={extras}
                editionSettings={editionSettings}
                broadcast={broadcast}
              />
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
