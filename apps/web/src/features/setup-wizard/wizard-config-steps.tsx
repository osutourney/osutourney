"use client"

import { useEffect, type FormEvent, type ReactNode } from "react"

export { FormatStep } from "./wizard-format-step"
export { RulesStep } from "./wizard-rules-step"
export { ScheduleStep } from "./wizard-schedule-step"
export { EligibilityStep } from "./wizard-eligibility-step"

export type Row = Record<string, unknown>

export const DEFAULT_TIMERS = {
  joinSec: 600,
  warmupVoteSec: 180,
  warmupPickSec: 120,
  downloadReadySec: 120,
  downloadGraceSec: 120,
  draftActionSec: 120,
  rollChoiceSec: 120,
  abortGraceSec: 30,
  playerLagAbortSec: 120,
  abortReadySec: 90,
  qualCloseSec: 60,
  timeoutSec: 120,
} as const

/** `form` id the wizard footer submits ("Save and continue" is the footer's only primary). */
export const WIZARD_STEP_FORM_ID = "setup-wizard-step"

export type WizardStepState = { saving: boolean; canSubmit: boolean }

/** Props every form step shares: the footer drives submit, the step reports its state. */
export type FormStepProps = {
  onSaved: () => void
  onStateChange: (state: WizardStepState) => void
}

/** Step body as a form the footer button submits (`form={WIZARD_STEP_FORM_ID}`). */
export function StepForm({
  saving,
  canSubmit,
  onSubmit,
  onStateChange,
  children,
}: {
  saving: boolean
  canSubmit: boolean
  onSubmit: () => void
  onStateChange: (state: WizardStepState) => void
  children: ReactNode
}) {
  useEffect(() => onStateChange({ saving, canSubmit }), [saving, canSubmit, onStateChange])
  return (
    <form
      id={WIZARD_STEP_FORM_ID}
      noValidate
      className="setup-wizard__form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        if (canSubmit && !saving) onSubmit()
      }}
    >
      {children}
    </form>
  )
}

export function numberOrNull(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
