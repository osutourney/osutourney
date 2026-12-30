"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { getEdition, getTournament, patchEdition, patchEditionStatus } from "@/lib/dashboard-api"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { EntitySelect } from "@/components/entity-select"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { usePendingAppeals } from "@/features/screening/use-pending-appeals"
import {
  readEditionSettings,
  readTournamentSettings,
  snapshotModulesOnLeaveDraft,
} from "@/lib/edition-config"
import {
  editionStatusNeedsConfirm,
  isEditionStatus,
  selectableEditionStatuses,
  type EditionStatus,
} from "@/lib/edition-status"
import { isApiError } from "@osutourney/api-client"
import { patchedEditionSettings } from "@osutourney/contracts/stored-edition-settings"

/**
 * Edition lifecycle as a select. Only valid transitions are offered, and moves
 * that go back, complete or archive ask for confirmation first.
 */
export function EditionStatusSelect({
  editionId,
  canEdit,
}: {
  editionId: string
  canEdit: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()

  const edition = useQuery({
    queryKey: ["dash-edition", editionId],
    queryFn: () => getEdition(editionId),
    staleTime: 60_000,
  })
  const tournamentId = String(edition.data?.tournament_id ?? "")
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournamentId],
    queryFn: () => getTournament(tournamentId),
    enabled: Boolean(tournamentId),
    staleTime: 60_000,
  })

  const setStatus = useMutation({
    mutationFn: async (status: EditionStatus) => {
      const current = readEditionSettings(edition.data?.settings)
      const next = snapshotModulesOnLeaveDraft(
        current,
        readTournamentSettings(tournament.data?.settings),
        status,
      )
      if (next.modulesSnapshot && next.modulesSnapshot !== current.modulesSnapshot) {
        await patchEdition(editionId, {
          settings: patchedEditionSettings(edition.data?.settings, { modulesSnapshot: next.modulesSnapshot }),
        })
      }
      return patchEditionStatus(editionId, status)
    },
    onMutate: () => notify.pending(t("dashboard:common.updating")),
    onSuccess: (_data, _status, dismiss) => {
      dismiss?.()
      notify.success(t("dashboard:common.statusUpdated"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (error, _status, dismiss) => {
      dismiss?.()
      const code = isApiError(error) ? (error.body as { code?: string } | null)?.code : null
      if (code === "REGISTRATION_DATES_PAST") notify.error(t("dashboard:editionStatus.datesPast"))
      else if (code === "LICENSE_REQUIRED") notify.error(t("dashboard:editionStatus.licenseRequired"))
      else notify.error(error)
    },
  })

  const current = String(edition.data?.status ?? "")
  const pendingAppeals = usePendingAppeals(editionId, canEdit && current === "assignment")
  if (!current) return null

  const label = (status: string) => t(`dashboard:editionStatus.${status}`)
  if (!canEdit) return <StatusChip kind="edition" status={current} label={label(current)} />

  async function change(next: string | null) {
    if (!next || next === current || !isEditionStatus(next)) return
    if (next === "active" && pendingAppeals > 0) {
      notify.error(t("dashboard:divisions.pendingAppeals", { count: String(pendingAppeals) }))
      return
    }
    if (editionStatusNeedsConfirm(current, next)) {
      const ok = await feedback.confirm({
        title: t("dashboard:editionStatus.confirmTitle", { status: label(next) }),
        description: t("dashboard:editionStatus.confirmBody"),
        confirmLabel: t("dashboard:common.confirm"),
        destructive: next === "archived",
      })
      if (!ok) return
    }
    setStatus.mutate(next)
  }

  return (
    <EntitySelect
      size="sm"
      value={current}
      disabled={setStatus.isPending}
      onValueChange={(next) => void change(next)}
      options={selectableEditionStatuses(current).map((status) => ({
        value: status,
        label: label(status),
      }))}
    />
  )
}
