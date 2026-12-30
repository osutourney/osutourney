"use client"

import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { Segmented } from "@osutourney/ui"
import { IconShieldCheck, IconUsers } from "@tabler/icons-react"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Edition fields shared by Settings → General and the setup wizard (same look, same help). */

export function GamemodeField({ value, onChange, disabled }: {
  value: string; onChange: (value: string) => void; disabled?: boolean
}) {
  const { t } = useSiteI18n()
  return (
    <FormField
      label={t("dashboard:edition.gamemode")}
      description={t("dashboard:edition.gamemodeHint")}
      optionsHelp={[
        { label: "osu!", description: t("dashboard:edition.gamemodeHelp.osu") },
        { label: "Taiko", description: t("dashboard:edition.gamemodeHelp.taiko") },
        { label: "Catch", description: t("dashboard:edition.gamemodeHelp.fruits") },
        { label: "Mania", description: t("dashboard:edition.gamemodeHelp.mania") },
      ]}
    >
      <Segmented
        block
        disabled={disabled}
        aria-label={t("dashboard:edition.gamemode")}
        value={value}
        onValueChange={onChange}
        options={[
          { value: "osu", label: "osu!" },
          { value: "taiko", label: "Taiko" },
          { value: "fruits", label: "Catch" },
          { value: "mania", label: "Mania" },
        ]}
      />
    </FormField>
  )
}

export function WinConditionField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useSiteI18n()
  return (
    <FormField
      label={t("dashboard:edition.winCondition")}
      description={t("dashboard:edition.winConditionHint")}
      optionsHelp={[
        { label: "Score", description: t("dashboard:edition.winConditionHelp.score") },
        { label: t("dashboard:edition.accuracy"), description: t("dashboard:edition.winConditionHelp.accuracy") },
        { label: "Combo", description: t("dashboard:edition.winConditionHelp.combo") },
        { label: "ScoreV2 (V2)", description: t("dashboard:edition.winConditionHelp.score_v2") },
      ]}
    >
      <Segmented
        block
        aria-label={t("dashboard:edition.winCondition")}
        value={value}
        onValueChange={onChange}
        options={[
          { value: "score", label: "Score" },
          { value: "accuracy", label: t("dashboard:edition.accuracy") },
          { value: "combo", label: "Combo" },
          { value: "score_v2", label: "V2" },
        ]}
      />
    </FormField>
  )
}

export function TeamFormationField({
  value,
  onChange,
  className,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  className?: string
  disabled?: boolean
}) {
  const { t } = useSiteI18n()
  return (
    <FormField
      className={className}
      label={t("dashboard:edition.teamFormation")}
      description={t("dashboard:edition.teamFormationHint")}
      optionsHelp={[
        {
          label: t("dashboard:edition.teamFormationPlayers"),
          description: t("dashboard:edition.teamFormationHelp.players"),
        },
        {
          label: t("dashboard:edition.teamFormationStaff"),
          description: t("dashboard:edition.teamFormationHelp.staff"),
        },
      ]}
    >
      <Segmented
        block
        disabled={disabled}
        aria-label={t("dashboard:edition.teamFormation")}
        value={value}
        onValueChange={(next) => onChange(normalizeTeamFormationMode(next))}
        options={[
          { value: "players", label: t("dashboard:edition.teamFormationPlayers"), icon: <IconUsers size={16} /> },
          { value: "staff", label: t("dashboard:edition.teamFormationStaff"), icon: <IconShieldCheck size={16} /> },
        ]}
      />
    </FormField>
  )
}
