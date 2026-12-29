import { Input, PropGrid, PropSwitch, Section, Segmented, Stack } from '@osutourney/ui';
import { IconLock, IconSitemap, IconTable, IconTargetArrow, IconWorld } from '@tabler/icons-react';
import { DateTimeField } from '@/components/datetime-range-field';
import { EntitySelect } from '@/components/entity-select';
import { FormField } from '@/components/form-field';
import { labelOf } from '@/components/resource-list';
import { ROUND_CODE_OPTIONS, roundCodeLabel, roundTypeForCode, type RoundCode } from '@/features/competition/round-options';
import type { Row, RoundDraft } from './round-draft';
import type { UseQueryResult } from '@tanstack/react-query';

export function RoundSetupColumn({
  t,
  showDivision,
  divisionId,
  patch,
  divisionRows,
  isLosersRound,
  code,
  stageCode,
  followsStage,
  mappoolId,
  inheritsStage,
  mappools,
  type,
  format,
  statsVisibility,
  enabled,
  isLive,
  startsAt,
  endsAt,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  showDivision: boolean;
  divisionId: string | null;
  patch: (partial: Partial<RoundDraft>) => void;
  divisionRows: Row[];
  isLosersRound: boolean;
  code: string;
  stageCode: string;
  followsStage: boolean;
  mappoolId: string | null;
  inheritsStage: boolean;
  mappools: UseQueryResult<unknown, Error>;
  type: string;
  format: string;
  statsVisibility: "private" | "public";
  enabled: boolean;
  isLive: boolean;
  startsAt: string;
  endsAt: string;
}) {
  return (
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
  );
}
