"use client"

import { Text } from "@osutourney/ui"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  coerceRollOutcome,
  rollChoosesContext,
  rollOutcomesForDraft,
  type RollOutcome,
} from "@/lib/rule-extras"

/** After-the-roll advantage: options depend on bans / protects counts. */
export function RollOutcomeField({
  bansPerTeam,
  protectsPerTeam,
  value,
  onChange,
}: {
  bansPerTeam: number
  protectsPerTeam: number
  value: RollOutcome
  onChange: (next: RollOutcome) => void
}) {
  const { t } = useSiteI18n()
  const allowed = rollOutcomesForDraft(bansPerTeam, protectsPerTeam)
  const context = rollChoosesContext(bansPerTeam, protectsPerTeam)

  if (allowed.length === 0) {
    return (
      <FormField
        label={t("dashboard:ruleExtras.rollOutcomeLabel")}
        description={t("dashboard:ruleExtras.rollOutcomeHint")}
      >
        <Text muted>{t("dashboard:ruleExtras.rollOutcomeNoDraft")}</Text>
      </FormField>
    )
  }

  const current = coerceRollOutcome(value, allowed)
  const chooses = () => {
    if (context === "protects") {
      return {
        label: t("dashboard:ruleExtras.rollOutcome.winner_chooses_protects"),
        help: t("dashboard:ruleExtras.rollOutcomeHelp.winner_chooses_protects"),
      }
    }
    if (context === "bans") {
      return {
        label: t("dashboard:ruleExtras.rollOutcome.winner_chooses_bans"),
        help: t("dashboard:ruleExtras.rollOutcomeHelp.winner_chooses_bans"),
      }
    }
    return {
      label: t("dashboard:ruleExtras.rollOutcome.winner_chooses"),
      help: t("dashboard:ruleExtras.rollOutcomeHelp.winner_chooses"),
    }
  }
  const { label: choosesLabel, help: choosesHelp } = chooses()
  const labelFor = (outcome: RollOutcome) =>
    outcome === "winner_chooses" ? choosesLabel : t(`dashboard:ruleExtras.rollOutcome.${outcome}`)
  const helpFor = (outcome: RollOutcome) =>
    outcome === "winner_chooses" ? choosesHelp : t(`dashboard:ruleExtras.rollOutcomeHelp.${outcome}`)

  return (
    <FormField
      label={t("dashboard:ruleExtras.rollOutcomeLabel")}
      description={t("dashboard:ruleExtras.rollOutcomeHint")}
      optionsHelp={allowed.map((outcome) => ({
        label: labelFor(outcome),
        description: helpFor(outcome),
      }))}
    >
      <EntitySelect
        value={current}
        onValueChange={(next) => {
          if (!next) return
          onChange(coerceRollOutcome(next, allowed))
        }}
        options={allowed.map((outcome) => ({ value: outcome, label: labelFor(outcome) }))}
      />
    </FormField>
  )
}
