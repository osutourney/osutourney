"use client"

import type { ReactNode } from "react"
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
import { IconRoute } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { listScreenings } from "@/lib/dashboard-api"
import { listRounds, listLobbies } from "@/features/competition/api"
import {
  beginCompetition,
  getDivisionPool,
  listEditionDivisions,
} from "@/lib/divisions-api"
import { useAfterPage } from "@/hooks/use-after-page"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { toEntityId } from "@/lib/public-id"
import {
  evaluateEditionOps,
  isOrphanPoolEntry,
  opsStepPath,
  shouldAutoOpenOpsGuide,
  shouldShowOpsGuide,
  type OpsStepId,
  type OpsStepStatus,
} from "./ops-readiness"
import "./edition-ops-guide.css"

type Row = Record<string, unknown>

function countUnassigned(rows: Row[]): number {
  return rows.filter((row) => row.division_id == null && row.divisionId == null).length
}

function countOrphans(rows: Row[]): number {
  return rows.filter(
    (row) => (row.division_id == null && row.divisionId == null) && isOrphanPoolEntry(row),
  ).length
}

/** Shared ops checklist data for strip, panel, and page banners. */
export function useEditionOpsReadiness(editionId: string | undefined, edition: Row | null | undefined) {
  const shown = Boolean(editionId) && shouldShowOpsGuide({ edition, canManage: true })
  // Six lists that only feed the checklist: they wait for what the page itself shows.
  const afterPage = useAfterPage()
  const enabled = shown && afterPage

  const screeningsQuery = useQuery({
    queryKey: ["screenings", editionId ?? ""],
    queryFn: () => listScreenings(String(editionId)),
    enabled,
    staleTime: 15_000,
  })
  const divisionsQuery = useQuery({
    queryKey: ["division-assignment", "divisions", editionId ?? ""],
    queryFn: () => listEditionDivisions(String(editionId)),
    enabled,
    staleTime: 30_000,
  })
  const roundsQuery = useQuery({
    queryKey: ["rounds", editionId ?? ""],
    queryFn: () => listRounds(toEntityId(String(editionId))),
    enabled,
    staleTime: 30_000,
  })
  const lobbiesQuery = useQuery({
    queryKey: ["lobbies", editionId ?? ""],
    queryFn: () => listLobbies(toEntityId(String(editionId))),
    enabled,
    staleTime: 15_000,
  })
  const playersQuery = useQuery({
    queryKey: ["division-assignment", "pool", editionId ?? "", "player", "unassigned"],
    queryFn: () => getDivisionPool(String(editionId), { type: "player", unassignedOnly: true }),
    enabled,
    staleTime: 15_000,
  })
  const teamsQuery = useQuery({
    queryKey: ["division-assignment", "pool", editionId ?? "", "team", "unassigned"],
    queryFn: () => getDivisionPool(String(editionId), { type: "team", unassignedOnly: true }),
    enabled,
    staleTime: 15_000,
  })

  const loading =
    shown
    && (!afterPage
      || screeningsQuery.isLoading
      || divisionsQuery.isLoading
      || roundsQuery.isLoading
      || lobbiesQuery.isLoading
      || playersQuery.isLoading
      || teamsQuery.isLoading)

  const readiness = useMemo(() => {
    const players = (playersQuery.data ?? []) as Row[]
    const teams = (teamsQuery.data ?? []) as Row[]
    return evaluateEditionOps({
      edition,
      screenings: (screeningsQuery.data ?? []) as Row[],
      divisions: divisionsQuery.data ?? [],
      rounds: rowsOf(roundsQuery.data),
      lobbies: rowsOf(lobbiesQuery.data),
      unassignedCount: countUnassigned(players) + countUnassigned(teams),
      orphanUnassignedCount: countOrphans(players) + countOrphans(teams),
    })
  }, [
    edition,
    screeningsQuery.data,
    divisionsQuery.data,
    roundsQuery.data,
    lobbiesQuery.data,
    playersQuery.data,
    teamsQuery.data,
  ])

  return { readiness, loading, enabled: shown }
}

function useOpsPrimaryAction(editionId: string, readiness: ReturnType<typeof evaluateEditionOps>) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    void qc.invalidateQueries({ queryKey: ["division-assignment"] })
    void qc.invalidateQueries({ queryKey: ["screenings", editionId] })
    void qc.invalidateQueries({ queryKey: ["lobbies", editionId] })
    void qc.invalidateQueries({ queryKey: ["rounds", editionId] })
    void qc.invalidateQueries({ queryKey: ["matches", editionId] })
  }

  const begin = useMutation({
    mutationFn: () => beginCompetition(editionId, { startDivisions: true }),
    onSuccess: () => {
      notify.success(t("dashboard:edition.opsGuide.toasts.tournamentStarted"))
      invalidate()
    },
    onError: (error) => notify.error(error),
  })

  const current = readiness.currentStep
  const busy = begin.isPending

  const runPrimary = () => {
    if (!current) return
    if (current.primaryAction === "beginCompetition") begin.mutate()
  }

  const ctaLabel = current
    ? t(`dashboard:edition.opsGuide.ctaByStep.${current.id}`)
    : t("dashboard:edition.opsGuide.cta")

  return { runPrimary, ctaLabel, busy, current }
}

function readDismissed(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1"
  } catch (error) {
    console.warn("Ops guide preference not readable", error)
    return false
  }
}

function saveDismissed(key: string) {
  try {
    window.localStorage.setItem(key, "1")
  } catch (error) {
    console.warn("Ops guide preference not saved", error)
  }
}

/**
 * Auto-opens once per edition when status is screening; reopenable from the
 * Ops topbar button / checklist strip.
 */
export function useEditionOpsGuide({
  editionId,
  edition,
  canManage,
}: {
  editionId?: string
  edition?: Row | null
  canManage: boolean
}) {
  const [open, setOpen] = useState(false)
  // "Later" holds for this edition until it moves to another status.
  const dismissKey = editionId ? `osutourney.ops-guide.${editionId}.${String(edition?.status ?? "")}` : null
  const visible = shouldShowOpsGuide({ edition, canManage })
  const shouldAuto = shouldAutoOpenOpsGuide({ edition, canManage })
  const { readiness } = useEditionOpsReadiness(
    visible ? editionId : undefined,
    edition,
  )

  useEffect(() => {
    if (!editionId || !visible) {
      setOpen(false)
      return
    }
    if (shouldAuto && dismissKey && !readDismissed(dismissKey)) setOpen(true)
  }, [editionId, visible, shouldAuto, dismissKey])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next && dismissKey) saveDismissed(dismissKey)
  }

  return {
    open,
    setOpen: handleOpenChange,
    reopen: () => setOpen(true),
    visible,
    pending: visible && !readiness.allComplete,
  }
}

export function EditionOpsGuide({
  open,
  onOpenChange,
  editionId,
  editionBase,
  edition,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editionId: string
  editionBase: string
  edition: Row | null | undefined
}) {
  const { t } = useSiteI18n()
  const { readiness, loading } = useEditionOpsReadiness(editionId, edition)
  const { runPrimary, ctaLabel, busy } = useOpsPrimaryAction(editionId, readiness)
  const [stepId, setStepId] = useState<OpsStepId | null>(null)

  useEffect(() => {
    if (!open) return
    setStepId(readiness.currentStep?.id ?? readiness.applicableSteps.at(-1)?.id ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const activeStep: OpsStepStatus | null =
    readiness.applicableSteps.find((step) => step.id === stepId)
    ?? readiness.currentStep
    ?? readiness.applicableSteps[0]
    ?? null

  const isCurrent = activeStep?.id === readiness.currentStep?.id
  const canRunPrimary = Boolean(
    isCurrent && activeStep && activeStep.primaryAction === "beginCompetition",
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="ops-guide">
        <DialogHeader>
          <DialogTitle>{t("dashboard:edition.opsGuide.title")}</DialogTitle>
          <DialogDescription>
            {t("dashboard:edition.opsGuide.description", {
              done: readiness.completedCount,
              total: readiness.totalCount,
            })}
          </DialogDescription>
        </DialogHeader>

        <Steps aria-label={t("dashboard:edition.opsGuide.title")}>
          {readiness.applicableSteps.map((step, index) => (
            <StepButton
              key={step.id}
              index={index}
              active={step.id === activeStep?.id}
              done={step.complete}
              label={
                <>
                  {t(`dashboard:edition.opsGuide.steps.${step.id}`)}
                  {step.optional ? " *" : ""}
                </>
              }
              onClick={() => setStepId(step.id)}
            />
          ))}
        </Steps>

        <div className="ops-guide__body">
          {loading ? (
            <LoadingState />
          ) : readiness.allComplete ? (
            <div className="ops-guide__hint">
              <div className="ops-guide__hint-title">{t("dashboard:edition.opsGuide.allDoneTitle")}</div>
              <Text muted>{t("dashboard:edition.opsGuide.allDoneHint")}</Text>
            </div>
          ) : activeStep ? (
            <div className="ops-guide__hint">
              <div className="ops-guide__hint-title">
                {t(`dashboard:edition.opsGuide.steps.${activeStep.id}`)}
              </div>
              <Text muted>{t(`dashboard:edition.opsGuide.hints.${activeStep.id}`, {
                division: readiness.defaultDivisionName ?? "Main",
                orphans: String(readiness.orphanUnassignedCount),
              })}</Text>
              {readiness.orphanUnassignedCount > 0 && activeStep.id === "startTournament" ? (
                <Text muted>
                  {t("dashboard:edition.opsGuide.orphanHint", {
                    count: String(readiness.orphanUnassignedCount),
                    division: readiness.defaultDivisionName ?? "Main",
                  })}
                </Text>
              ) : null}
              <div className="ops-guide__footer-actions">
                {canRunPrimary ? (
                  <Button loading={busy} onClick={() => {
                    runPrimary()
                    onOpenChange(false)
                  }}>
                    {ctaLabel}
                  </Button>
                ) : (
                  <Button
                    render={<Link href={opsStepPath(editionBase, activeStep.href, activeStep.id, readiness.qualifierRoundId)} />}
                    onClick={() => onOpenChange(false)}
                  >
                    {t(`dashboard:edition.opsGuide.ctaByStep.${activeStep.id}`)}
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </div>

        <footer className="ops-guide__footer">
          <Text muted>
            {readiness.allComplete
              ? t("dashboard:edition.opsGuide.allDoneHint")
              : t("dashboard:edition.opsGuide.remainingHint", {
                  remaining: readiness.totalCount - readiness.completedCount,
                })}
          </Text>
          <div className="ops-guide__footer-actions">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t("dashboard:edition.opsGuide.continueLater")}
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  )
}

/** Persistent next-step strip under the edition topbar. */
export function EditionOpsStrip({
  editionId,
  editionBase,
  edition,
  onOpenGuide,
}: {
  editionId: string
  editionBase: string
  edition: Row | null | undefined
  onOpenGuide: () => void
}) {
  const { t } = useSiteI18n()
  const { readiness, loading } = useEditionOpsReadiness(editionId, edition)
  const { runPrimary, ctaLabel, busy, current } = useOpsPrimaryAction(editionId, readiness)
  if (loading) return null

  const stepLabel = current
    ? t(`dashboard:edition.opsGuide.steps.${current.id}`)
    : t("dashboard:edition.opsGuide.allDoneTitle")

  const canRun = current?.primaryAction === "beginCompetition"

  return (
    <div className="ops-guide-strip" role="status">
      <div className="ops-guide-strip__copy">
        <div className="ops-guide-strip__title">
          {t("dashboard:edition.opsGuide.stripTitle", { step: stepLabel })}
        </div>
        <div className="ops-guide-strip__meta">
          {t("dashboard:edition.opsGuide.stripProgress", {
            done: readiness.completedCount,
            total: readiness.totalCount,
          })}
          {readiness.orphanUnassignedCount > 0
            ? ` · ${t("dashboard:edition.opsGuide.orphanStrip", {
                count: String(readiness.orphanUnassignedCount),
              })}`
            : ""}
        </div>
      </div>
      <div className="ops-guide-strip__actions">
        <Button size="sm" variant="ghost" onClick={onOpenGuide}>
          <IconRoute size={16} aria-hidden />
          {t("dashboard:edition.opsGuide.open")}
        </Button>
        {current ? (
          canRun ? (
            <Button size="sm" loading={busy} onClick={() => runPrimary()}>
              {ctaLabel}
            </Button>
          ) : (
            <Button size="sm" render={<Link href={opsStepPath(editionBase, current.href, current.id, readiness.qualifierRoundId)} />}>
              {ctaLabel}
            </Button>
          )
        ) : null}
      </div>
    </div>
  )
}

/** Inline banner when the page matches the current ops step. */
export function EditionOpsNextBanner({
  editionId,
  edition,
  editionBase,
  stepIds,
  fallback = null,
}: {
  editionId: string
  edition: Row | null | undefined
  editionBase: string
  stepIds: readonly OpsStepId[]
  /** Shown when none of those steps is pending. */
  fallback?: ReactNode
}) {
  const { t } = useSiteI18n()
  const visible = shouldShowOpsGuide({ edition, canManage: true })
  const { readiness } = useEditionOpsReadiness(visible ? editionId : undefined, edition)
  const { runPrimary, ctaLabel, busy, current } = useOpsPrimaryAction(editionId, readiness)
  if (!current || !stepIds.includes(current.id)) return fallback

  const canRun = current.primaryAction === "beginCompetition"

  return (
    <div className="ops-guide-banner" role="status">
      <div className="ops-guide-banner__copy">
        <div className="ops-guide-banner__title">
          {t(`dashboard:edition.opsGuide.steps.${current.id}`)}
        </div>
        <div className="ops-guide-banner__hint">
          {t(`dashboard:edition.opsGuide.hints.${current.id}`, {
            division: readiness.defaultDivisionName ?? "Main",
            orphans: String(readiness.orphanUnassignedCount),
          })}
        </div>
      </div>
      {canRun ? (
        <Button size="sm" loading={busy} onClick={() => runPrimary()}>
          {ctaLabel}
        </Button>
      ) : (
        <Button size="sm" render={<Link href={opsStepPath(editionBase, current.href, current.id, readiness.qualifierRoundId)} />}>
          {ctaLabel}
        </Button>
      )}
    </div>
  )
}
