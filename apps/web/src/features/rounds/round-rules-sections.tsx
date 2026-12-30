'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { readRosterRules } from '@osutourney/rules/roster-rules';
import { NumberStepper, PropGrid, PropSwitch, Section, Segmented } from '@osutourney/ui';
import { EntitySelect } from '@/components/entity-select';
import { FormField } from '@/components/form-field';
import { BroadcastTemplatesFields } from '@/components/broadcast-templates-fields';
import { MatchRuleExtras } from '@/features/settings/match-rule-extras';
import { RollOutcomeField } from '@/components/roll-outcome-field';
import { firstToFromSeries } from '@/lib/rule-extras';
import type { RoundDraft } from './round-draft';
import { SEEDING_METHODS } from './seeding-options';
import type { RuleExtras } from '../../lib/rule-extras';
import type { BroadcastTemplatesDraft } from '../../components/broadcast-templates-fields';

export function RoundRulesSections({
  t,
  editionTeamSize,
  playersPerSide,
  patch,
  playsAll,
  isQualifier,
  qualPoolRuns,
  teamsPerLobby,
  lineupMode,
  requireFullRoster,
  scoringMode,
  seedingMethod,
  bestOf,
  bans,
  setDraftCount,
  protects,
  preset,
  extras,
  editionSettings,
  broadcast,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  editionTeamSize: number;
  playersPerSide: string;
  patch: (partial: Partial<RoundDraft>) => void;
  playsAll: boolean;
  isQualifier: boolean;
  qualPoolRuns: string;
  teamsPerLobby: string;
  lineupMode: string;
  requireFullRoster: boolean;
  scoringMode: string;
  seedingMethod: string;
  bestOf: string;
  bans: string;
  setDraftCount: (partial: Partial<Pick<RoundDraft, "bans" | "protects">>) => void;
  protects: string;
  preset: string;
  extras: RuleExtras;
  editionSettings: Record<string, unknown>;
  broadcast: BroadcastTemplatesDraft;
}) {
  const { lng } = useParams<{ lng: string }>();
  return (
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
              <Link href={`/${lng}/docs/seeding`} target="_blank">
                {t("dashboard:structure.seedingFormulasLink")}
              </Link>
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
  );
}
