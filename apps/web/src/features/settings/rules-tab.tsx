"use client"

import {
  Button,
  NumberStepper,
  Segmented,
  Stack,
  Switch,
  Text,
} from "@osutourney/ui"
import { IconRestore } from "@tabler/icons-react"
import { FormField } from "@/components/form-field"
import { BroadcastTemplatesFields } from "@/components/broadcast-templates-fields"
import { MatchRuleExtras, WarmupsSwitch } from "@/features/settings/match-rule-extras"
import { RollOutcomeField } from "@/components/roll-outcome-field"
import { FmRulesInheritEditor } from "@/features/fm-rules/fm-rules-inherit"
import {
  SettingsCard,
  SettingsGrid,
  SettingsSaveBar,
  SettingsSwitchRow,
  SettingsToggle,
} from "@/features/settings/settings-card"
import { firstToFromSeries } from "@/lib/rule-extras"
import { TIMER_KEYS, type Row } from "./rules-tab-helpers"
import { useRulesTab } from "./use-rules-tab"

/**
 * Settings → Rules: series and draft open; notices, lobby, timers, extras, Free Mod and broadcast
 * folded. Every block shares one save bar.
 */
export function RulesTab({ edition, editionId }: { edition: Row; editionId: string }) {
  const {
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
  } = useRulesTab({ edition, editionId })

  return (
    <Stack>
      <SettingsCard level="required"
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

      <SettingsCard level="required" title={t("dashboard:rules.sectionDraft")}>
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

      <SettingsCard level="optional" title={t("dashboard:rules.sectionNotices")} collapsible defaultOpen={false}>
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

      <SettingsCard level="optional" title={t("dashboard:rules.sectionLobby")} collapsible defaultOpen={false}>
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

      <SettingsCard level="advanced"
        title={t("dashboard:rules.timersTitle")}
        description={t("dashboard:rules.timersHint")}
        badge={t("dashboard:rules.badgeAutoref")}
        collapsible
        defaultOpen={false}
      >
        <SettingsGrid columns={4}>{TIMER_KEYS.map(timerInput)}</SettingsGrid>
      </SettingsCard>

      <SettingsCard level="advanced"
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

      <SettingsCard level="advanced"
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

      <SettingsCard level="optional"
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
