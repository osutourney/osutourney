"use client"

import type { EditionRuleChangeDto } from "@osutourney/contracts/dashboard"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getRuleImpact } from "@/lib/dashboard-api"

/** Guards the edition rules players signed up under. */
export function useRuleImpact(editionId: string) {
  const { t } = useSiteI18n()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const current = useQuery({ queryKey: ["edition-rule-impact", editionId], queryFn: () => getRuleImpact(editionId, {}) })

  /** Asks first when the change leaves registered players or teams out; resolves false to cancel. */
  async function confirmRuleChange(change: EditionRuleChangeDto): Promise<boolean> {
    const impact = await getRuleImpact(editionId, change)
    void qc.invalidateQueries({ queryKey: ["edition-rule-impact", editionId] })
    if (!impact.players && !impact.teams) return true
    return feedback.confirm({
      title: t("dashboard:edition.ruleImpactTitle"),
      description: t("dashboard:edition.ruleImpactBody", { players: String(impact.players), teams: String(impact.teams) }),
      confirmLabel: t("dashboard:edition.ruleImpactConfirm"),
      destructive: true,
    })
  }

  return { locked: (current.data?.entrants ?? 0) > 0, confirmRuleChange }
}
