"use client"

import { NumberStepper, PropGrid } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { patchEdition } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  type FormStepProps,
  type Row,
  numberOrNull,
  StepForm,
} from "./wizard-config-steps"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

/** Step 5: Optional eligibility (open ranks allowed — empty fields mean no limit). */
export function EligibilityStep({
  edition,
  editionId,
  onSaved,
  onStateChange,
}: FormStepProps & {
  edition: Row
  editionId: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [minRank, setMinRank] = useState("")
  const [maxRank, setMaxRank] = useState("")
  const [maxPerformance, setMaxPerformance] = useState("")

  useEffect(() => {
    const stored = readStoredEditionSettings(edition.settings).eligibility ?? {}
    const valueOf = (...keys: string[]) => {
      for (const key of keys) {
        const fromStored = stored[key]
        if (fromStored != null && !Array.isArray(fromStored)) return String(fromStored)
        const fromEdition = edition[key]
        if (fromEdition != null && !Array.isArray(fromEdition)) return String(fromEdition)
      }
      return ""
    }
    setMinRank(valueOf("minRank", "min_rank"))
    setMaxRank(valueOf("maxRank", "max_rank"))
    setMaxPerformance(valueOf("maxPerformance", "maxPp"))
  }, [edition])

  const save = useMutation({
    mutationFn: () => {
      const eligibility = {
        minRank: numberOrNull(minRank),
        maxRank: numberOrNull(maxRank),
        maxPp: numberOrNull(maxPerformance),
        maxPerformance: numberOrNull(maxPerformance),
        countries: Array.isArray(edition.countries) ? edition.countries : [],
      }
      return patchEdition(editionId, {
        minRank: eligibility.minRank,
        maxRank: eligibility.maxRank,
        countries: eligibility.countries as string[],
        settings: patchedEditionSettings(edition.settings, { eligibility }),
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      onSaved()
    },
    onError: (error) => notify.error(error),
  })

  const open = t("dashboard:eligibility.openShort")

  return (
    <StepForm saving={save.isPending} canSubmit onSubmit={() => save.mutate()} onStateChange={onStateChange}>
      <PropGrid columns={3}>
        <FormField
          label={t("dashboard:eligibility.minRank")}
          description={t("dashboard:eligibility.minRankHint")}
        >
          <NumberStepper
            min={1}
            step={1000}
            placeholder={open}
            aria-label={t("dashboard:eligibility.minRank")}
            value={minRank}
            onChange={setMinRank}
          />
        </FormField>
        <FormField
          label={t("dashboard:eligibility.maxRank")}
          description={t("dashboard:eligibility.maxRankHint")}
        >
          <NumberStepper
            min={1}
            step={1000}
            placeholder={open}
            aria-label={t("dashboard:eligibility.maxRank")}
            value={maxRank}
            onChange={setMaxRank}
          />
        </FormField>
        <FormField label={t("dashboard:settings.maxPp")} description={t("dashboard:eligibility.maxPpHint")}>
          <NumberStepper
            min={0}
            step={100}
            placeholder={open}
            aria-label={t("dashboard:settings.maxPp")}
            value={maxPerformance}
            onChange={setMaxPerformance}
          />
        </FormField>
      </PropGrid>
      <p className="prop-field__note">
        {t("dashboard:eligibility.optionalHint")} {t("dashboard:setupWizard.eligibilityMoreHint")}
      </p>
    </StepForm>
  )
}
