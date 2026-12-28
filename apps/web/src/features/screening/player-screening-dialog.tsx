"use client"

import { rowsOf } from "@/lib/paged-list"
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  LoadingState,
  Stack,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useEffect, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { StatusChip } from "@/components/status-chip"
import {
  createScreening,
  finalizeScreening,
  listScreenings,
  revertScreening,
} from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type Row = Record<string, unknown>

/**
 * Screen a player without leaving the player list: creates the screening when it
 * does not exist yet, then approves, rejects (appealable or final) or reverts it.
 * Appeals are still answered from the Screenings page.
 */
export function PlayerScreeningDialog({
  editionId,
  player,
  playerName,
  screeningsHref,
  open,
  onOpenChange,
  onDone,
}: {
  editionId: string
  /** Player row being screened. */
  player: Row | null
  playerName: string
  screeningsHref: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const [allowAppeal, setAllowAppeal] = useState(true)
  const [notes, setNotes] = useState("")

  const screenings = useQuery({
    queryKey: ["screenings", editionId],
    queryFn: () => listScreenings(editionId),
    enabled: open,
  })
  const playerId = player ? String(player.id) : ""
  const existing =
    rowsOf(screenings.data).find((row) => String(row.player_id) === playerId) ?? null
  const status = String(existing?.status ?? "pending")
  const decided = status === "approved" || status === "rejected"

  useEffect(() => {
    if (!open) return
    setAllowAppeal(existing?.appealable !== false)
    setNotes(String(existing?.notes ?? ""))
    // Re-seed when the dialog opens for another player or the screening loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, playerId, existing?.id])

  const finish = (message: string) => {
    notify.success(message)
    void qc.invalidateQueries({ queryKey: ["screenings", editionId] })
    onDone()
    onOpenChange(false)
  }

  const decide = useMutation({
    mutationFn: async (next: "approved" | "rejected") => {
      const screening = existing ?? ((await createScreening({ edition_id: editionId, player_id: playerId })) as Row)
      return finalizeScreening(String(screening.id), {
        status: next,
        notes: notes.trim() || undefined,
        appealable: next === "rejected" ? allowAppeal : undefined,
      })
    },
    onSuccess: (_, next) =>
      finish(t(next === "approved" ? "dashboard:screenings.approved" : "dashboard:screenings.rejected")),
    onError: (error) => notify.error(error),
  })
  const revert = useMutation({
    mutationFn: () => revertScreening(String(existing?.id)),
    onSuccess: () => finish(t("dashboard:screenings.reverted")),
    onError: (error) => notify.error(error),
  })

  async function confirmDecision(next: "approved" | "rejected") {
    const final = next === "rejected" && !allowAppeal
    const ok = await feedback.confirm(
      next === "approved"
        ? {
            title: t("dashboard:screenings.approveConfirmTitle"),
            description: t("dashboard:screenings.approveConfirmBody"),
            confirmLabel: t("dashboard:ops.approve"),
          }
        : {
            title: t(final ? "dashboard:screenings.rejectFinalConfirmTitle" : "dashboard:screenings.rejectConfirmTitle"),
            description: t(final ? "dashboard:screenings.rejectFinalConfirmBody" : "dashboard:screenings.rejectConfirmBody"),
            confirmLabel: t(final ? "dashboard:screenings.rejectFinal" : "dashboard:ops.reject"),
            destructive: true,
          },
    )
    if (ok) decide.mutate(next)
  }

  async function confirmRevert() {
    const ok = await feedback.confirm({
      title: t("dashboard:screenings.revertConfirmTitle"),
      description: t("dashboard:screenings.revertConfirmBody"),
      confirmLabel: t("dashboard:screenings.revert"),
      destructive: true,
    })
    if (ok) revert.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:screenings.playerTitle", { name: playerName })}</DialogTitle>
        </DialogHeader>
        {screenings.isLoading ? (
          <LoadingState />
        ) : (
          <Stack spacing="tight">
            <Toolbar>
              <Text>
                <strong>{t("dashboard:common.colStatus")}</strong>
              </Text>
              {existing ? (
                <StatusChip kind="screening" status={status} />
              ) : (
                <Text muted>{t("dashboard:screenings.notScreenedYet")}</Text>
              )}
            </Toolbar>
            <Textarea
              rows={3}
              value={notes}
              placeholder={t("dashboard:screenings.notes")}
              onChange={(event) => setNotes(event.target.value)}
            />
            <Toolbar>
              <Checkbox
                aria-label={t("dashboard:screenings.allowAppeal")}
                checked={allowAppeal}
                onCheckedChange={(checked) => setAllowAppeal(checked === true)}
              />
              <Text>{t("dashboard:screenings.allowAppeal")}</Text>
            </Toolbar>
            <Text muted>{t("dashboard:screenings.allowAppealHint")}</Text>
            <Toolbar>
              <Button
                disabled={decide.isPending || revert.isPending}
                loading={decide.isPending && decide.variables === "approved"}
                onClick={() => void confirmDecision("approved")}
              >
                {t("dashboard:ops.approve")}
              </Button>
              <Button
                variant="destructive"
                disabled={decide.isPending || revert.isPending}
                loading={decide.isPending && decide.variables === "rejected"}
                onClick={() => void confirmDecision("rejected")}
              >
                {t(allowAppeal ? "dashboard:ops.reject" : "dashboard:screenings.rejectFinal")}
              </Button>
              {existing && decided ? (
                <Button
                  variant="ghost"
                  disabled={decide.isPending}
                  loading={revert.isPending}
                  onClick={() => void confirmRevert()}
                >
                  {t("dashboard:screenings.revert")}
                </Button>
              ) : null}
            </Toolbar>
            <Link href={screeningsHref}>
              <Text muted>{t("dashboard:screenings.openScreenings")}</Text>
            </Link>
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  )
}
