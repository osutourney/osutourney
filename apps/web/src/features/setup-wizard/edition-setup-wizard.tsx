"use client"

import { rowsOf } from "@/lib/paged-list"
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  LoadingState,
  StepButton,
  Steps,
  Text,
} from "@osutourney/ui"
import { IconArrowLeft, IconArrowRight, IconCheck } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { listRounds } from "@/features/competition/api"
import { patchEdition } from "@/lib/dashboard-api"
import { listEditionDivisions } from "@/lib/divisions-api"
import { editionModules } from "@/lib/edition-portal-theme"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { listMappools } from "@/features/mappool/api"
import { toEntityId } from "@/lib/public-id"
import {
  evaluateEditionSetup,
  SETUP_STEP_IDS,
  shouldAutoOpenSetupWizard,
} from "./setup-readiness"
import { FormatPresetStep } from "./format-preset-step"
import {
  EligibilityStep,
  FormatStep,
  RulesStep,
  ScheduleStep,
  WIZARD_STEP_FORM_ID,
  type WizardStepState,
} from "./wizard-config-steps"
import {
  BindPoolsReviewStep,
  DivisionsRoundsStep,
  MappoolsBeatmapsStep,
} from "./wizard-structure-steps"
import { LevelTag } from "@/components/level-tag"
import { SETUP_STEP_LEVEL } from "./setup-step-level"
import "./edition-setup-wizard.css"
import { patchedEditionSettings } from "@osutourney/contracts/stored-edition-settings"

type Row = Record<string, unknown>

/** Steps that are a form: the footer's primary button saves them and moves on. */
const FORM_STEPS = new Set(["preset", "format", "rules", "schedule", "eligibility"])
const IDLE_STEP: WizardStepState = { saving: false, canSubmit: true }

/**
 * Per-edition Setup Wizard controller: auto-opens once per session on unfinished
 * `draft` editions for hosts, and can always be reopened manually via `reopen()`.
 */
export function useEditionSetupWizard({
  editionId,
  edition,
  canManage,
}: {
  editionId?: string
  edition?: Row | null
  canManage: boolean
}) {
  const [open, setOpen] = useState(false)
  const [dismissedEditionId, setDismissedEditionId] = useState<string | null>(null)

  const shouldAuto = shouldAutoOpenSetupWizard({ edition, canManage })

  useEffect(() => {
    if (!editionId) {
      setOpen(false)
      return
    }
    if (shouldAuto && dismissedEditionId !== editionId) {
      setOpen(true)
    }
  }, [editionId, shouldAuto, dismissedEditionId])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next && editionId) setDismissedEditionId(editionId)
  }

  return {
    open,
    setOpen: handleOpenChange,
    reopen: () => setOpen(true),
    pending: shouldAuto,
  }
}

export function EditionSetupWizard({
  open,
  onOpenChange,
  editionId,
  tournamentId,
  edition,
  tournament,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editionId: string
  tournamentId: string
  edition: Row | null | undefined
  tournament: Row | null | undefined
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [stepIndex, setStepIndex] = useState(0)
  const [stepState, setStepState] = useState<WizardStepState>(IDLE_STEP)
  useEffect(() => setStepState(IDLE_STEP), [stepIndex])

  const divisionsQuery = useQuery({
    queryKey: ["division-assignment", "divisions", editionId],
    queryFn: () => listEditionDivisions(editionId),
    enabled: open && Boolean(editionId),
  })
  const roundsQuery = useQuery({
    queryKey: ["rounds", editionId],
    queryFn: () => listRounds(toEntityId(editionId)),
    enabled: open && Boolean(editionId),
  })
  const mappoolsQuery = useQuery({
    queryKey: ["mappools", editionId],
    queryFn: () => listMappools(editionId),
    enabled: open && Boolean(editionId),
  })

  const divisions = useMemo(() => divisionsQuery.data ?? [], [divisionsQuery.data])
  const single = !editionModules({ ...edition, tournament }).multiDivision
  const rounds = useMemo(() => rowsOf(roundsQuery.data), [roundsQuery.data])
  const mappools = useMemo(() => (mappoolsQuery.data ?? []) as Row[], [mappoolsQuery.data])

  const readiness = useMemo(
    () =>
      evaluateEditionSetup({
        edition,
        tournament,
        divisions,
        rounds,
        mappools,
      }),
    [edition, tournament, divisions, rounds, mappools],
  )

  useEffect(() => {
    if (!open) return
    const firstIncomplete = readiness.steps.findIndex((step) => !step.complete)
    setStepIndex(firstIncomplete >= 0 ? firstIncomplete : SETUP_STEP_IDS.length - 1)
    // Only jump to the first incomplete step when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const finish = useMutation({
    mutationFn: async () => {
      if (!readiness.allComplete) {
        throw new Error(t("dashboard:setupWizard.incompleteError"))
      }
      const settings = patchedEditionSettings(edition?.settings, {
        setupCompletedAt: new Date().toISOString(),
      })
      await patchEdition(editionId, { settings })
    },
    onSuccess: () => {
      notify.success(t("dashboard:setupWizard.completedToast"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      onOpenChange(false)
    },
    onError: (error) => notify.error(error),
  })

  const currentStep = SETUP_STEP_IDS[stepIndex] ?? "preset"
  const goNext = () => setStepIndex((index) => Math.min(SETUP_STEP_IDS.length - 1, index + 1))
  const isLast = stepIndex >= SETUP_STEP_IDS.length - 1
  const loading = divisionsQuery.isLoading || roundsQuery.isLoading || mappoolsQuery.isLoading || !edition

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="setup-wizard">
        <DialogHeader>
          <DialogTitle>{t("dashboard:setupWizard.title")}</DialogTitle>
          <DialogDescription>
            {t("dashboard:setupWizard.description", {
              done: readiness.completedCount,
              total: readiness.totalCount,
            })}
          </DialogDescription>
        </DialogHeader>

        <Steps aria-label={t("dashboard:setupWizard.title")}>
          {readiness.steps.map((step, index) => (
            <StepButton
              key={step.id}
              index={index}
              active={index === stepIndex}
              done={step.complete}
              label={t(`dashboard:setupWizard.steps.${single && step.id === "divisions" ? "rounds" : step.id}`)}
              onClick={() => setStepIndex(index)}
            />
          ))}
        </Steps>

        <p className="settings-level">
          <LevelTag level={SETUP_STEP_LEVEL[currentStep]} />
          <Text muted>{t(`dashboard:level.${SETUP_STEP_LEVEL[currentStep]}Hint`)}</Text>
        </p>

        <div className="setup-wizard__body">
          {loading ? (
            <LoadingState />
          ) : currentStep === "preset" ? (
            <FormatPresetStep
              edition={edition}
              editionId={editionId}
              divisions={divisions}
              onSaved={goNext}
              onStateChange={setStepState}
            />
          ) : currentStep === "format" ? (
            <FormatStep
              edition={edition}
              tournament={tournament ?? {}}
              editionId={editionId}
              tournamentId={tournamentId}
              onSaved={goNext}
              onStateChange={setStepState}
            />
          ) : currentStep === "rules" ? (
            <RulesStep
              edition={edition}
              editionId={editionId}
              divisions={divisions}
              onSaved={goNext}
              onStateChange={setStepState}
            />
          ) : currentStep === "schedule" ? (
            <ScheduleStep
              edition={edition}
              tournament={tournament ?? {}}
              editionId={editionId}
              onSaved={goNext}
              onStateChange={setStepState}
            />
          ) : currentStep === "eligibility" ? (
            <EligibilityStep
              edition={edition}
              editionId={editionId}
              onSaved={goNext}
              onStateChange={setStepState}
            />
          ) : currentStep === "divisions" ? (
            <DivisionsRoundsStep
              editionId={editionId}
              divisions={divisions}
              rounds={rounds}
              single={single}
            />
          ) : currentStep === "mappools" ? (
            <MappoolsBeatmapsStep
              editionId={editionId}
              mappools={mappools}
            />
          ) : (
            <BindPoolsReviewStep
              editionId={editionId}
              divisions={divisions}
              rounds={rounds}
              mappools={mappools}
              readiness={readiness}
              onJumpStep={setStepIndex}
            />
          )}
        </div>

        <footer className="setup-wizard__footer">
          <Text muted>
            {readiness.allComplete
              ? t("dashboard:setupWizard.allReadyHint")
              : t("dashboard:setupWizard.remainingHint", {
                  remaining: readiness.totalCount - readiness.completedCount,
                })}
          </Text>
          <div className="setup-wizard__footer-actions">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t("dashboard:setupWizard.continueLater")}
            </Button>
            {stepIndex > 0 ? (
              <Button variant="outline" onClick={() => setStepIndex((i) => Math.max(0, i - 1))}>
                <IconArrowLeft size={16} />
                {t("dashboard:setupWizard.back")}
              </Button>
            ) : null}
            {currentStep === "eligibility" ? (
              <Button variant="outline" onClick={goNext}>
                {t("dashboard:setupWizard.skipOpen")}
              </Button>
            ) : null}
            {FORM_STEPS.has(currentStep) ? (
              <Button
                type="submit"
                form={WIZARD_STEP_FORM_ID}
                loading={stepState.saving}
                disabled={loading || !stepState.canSubmit}
              >
                {t("dashboard:setupWizard.saveAndContinue")}
                <IconArrowRight size={16} />
              </Button>
            ) : isLast ? (
              <Button disabled={!readiness.allComplete} loading={finish.isPending} onClick={() => finish.mutate()}>
                <IconCheck size={16} />
                {t("dashboard:setupWizard.finish")}
              </Button>
            ) : (
              <Button onClick={goNext}>
                {t("dashboard:setupWizard.next")}
                <IconArrowRight size={16} />
              </Button>
            )}
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  )
}
