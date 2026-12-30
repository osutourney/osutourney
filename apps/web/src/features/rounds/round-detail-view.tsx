"use client"

import { formatBestOfForRound } from "@osutourney/contracts/referee-rules-facts"
import {
  EmptyState,
  LoadingState,
  Section,
  Segmented,
  Stack,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { FormField } from "@/components/form-field"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { SettingsSaveBar } from "@/features/settings/settings-card"
import { QualifierSeedsPanel } from "@/features/stats/qualifier-seeds-panel"
import { asRecord } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { RoundSetupColumn } from "@/features/rounds/round-setup-column"
import { RoundRulesSections } from "@/features/rounds/round-rules-sections"
import { text } from "@/features/rounds/round-detail-model"
import type { RoundDetailPageModel } from "@/features/rounds/use-round-detail-page"

export function RoundDetailView({ model }: { model: RoundDetailPageModel }) {
  const {
    t,
    round_id,
    editionIdNum,
    rounds,
    mappools,
    edition,
    divisionRows,
    showDivision,
    round,
    editionSettings,
    defaults,
    editionTeamSize,
    isLive,
    baseline,
    setForm,
    patch,
    dirty,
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
    setDraftCount,
    isQualifier,
    playsAll,
    isLosersRound,
    stageCode,
    inheritsStage,
    save,
  } = model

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
