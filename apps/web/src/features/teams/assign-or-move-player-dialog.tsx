"use client"

import type { PlayerListItemView } from "@osutourney/contracts/entity-views"
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { rowUserDisplayName } from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { asPagedList } from "@/lib/paged-list"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import {
  assignPlayerTeam,
  listPlayers,
  transferPlayer,
  type RosterOverride,
} from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { type Row, teamIdOf, fullCode } from "@/features/teams/teams-model"

/** Assign a free agent, or move a player from another team (with confirmation). */
export function AssignOrMovePlayerDialog({
  editionId,
  team,
  onClose,
  onDone,
}: {
  editionId: string
  team: Row | null
  onClose: () => void
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const teamId = team ? String(team.id) : ""
  const teamLabel = team ? labelOf(team) : ""

  const freeAgents = useQuery({
    queryKey: ["players", editionId, "without-team"],
    queryFn: () => listPlayers({ edition_id: editionId, withoutTeam: "true" }),
    enabled: Boolean(teamId),
  })
  const allPlayers = useQuery({
    queryKey: ["players", editionId, "assign-dialog"],
    queryFn: () => listPlayers({ edition_id: editionId, limit: "200" }),
    enabled: Boolean(teamId),
  })

  const freeRows = useMemo(() => asPagedList<PlayerListItemView>(freeAgents.data, 200).items, [freeAgents.data])
  const otherTeamRows = useMemo(() => {
    const page = asPagedList<PlayerListItemView>(allPlayers.data, 200)
    return page.items.filter((row) => {
      const current = teamIdOf(row)
      return current != null && current !== teamId
    })
  }, [allPlayers.data, teamId])

  const selected =
    [...freeRows, ...otherTeamRows].find((row) => String(row.id) === playerId) ?? null
  const selectedTeamId = selected ? teamIdOf(selected) : null
  const isMove = Boolean(selectedTeamId)

  async function submit() {
    if (!playerId || !teamId || !selected) return
    if (isMove) {
      const fromName = String(selected.team_name ?? selectedTeamId ?? "")
      const ok = await feedback.confirm({
        title: t("dashboard:teams.changeTeamTitle", { name: rowUserDisplayName(selected) }),
        description: t("dashboard:teams.changeTeamBody", {
          from: fromName,
          to: teamLabel,
        }),
      })
      if (!ok) return
    } else {
      const ok = await feedback.confirm({
        title: t("dashboard:teams.assignPlayerTitle", { name: rowUserDisplayName(selected) }),
        description: t("dashboard:teams.assignPlayerBody", { team: teamLabel }),
      })
      if (!ok) return
    }

    const place = (override: RosterOverride = {}) =>
      isMove
        ? transferPlayer({ player_id: playerId, to_team_id: teamId, ...override })
        : assignPlayerTeam(playerId, { team_id: teamId, ...override })

    setBusy(true)
    try {
      try {
        await place()
      } catch (error) {
        const code = fullCode(error)
        if (!code) throw error
        const reason = await feedback.prompt({
          title: t("dashboard:teams.teamFullTitle", { team: teamLabel }),
          description: t(code === "TIER_FULL" ? "dashboard:teams.tierFullBody" : "dashboard:teams.teamFullBody", {
            name: rowUserDisplayName(selected),
            tier: String(selected?.tier ?? ""),
          }),
          placeholder: t("dashboard:teams.teamFullReason"),
          confirmLabel: t("dashboard:teams.teamFullConfirm"),
        })
        if (!reason?.trim()) return
        await place({ force: true, reason: reason.trim() })
      }
      notify.success(t(isMove ? "dashboard:teams.playerMoved" : "dashboard:teams.playerAdded"))
      setPlayerId(null)
      void freeAgents.refetch()
      void allPlayers.refetch()
      onDone()
      onClose()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={team !== null}
      onOpenChange={(open) => {
        if (!open) {
          setPlayerId(null)
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("dashboard:teams.addPlayersTitle", { name: teamLabel })}
          </DialogTitle>
          <DialogDescription>{t("dashboard:teams.addPlayersHintAssignOrMove")}</DialogDescription>
        </DialogHeader>
        <Stack spacing="loose">
          <FormField label={t("dashboard:teams.playerToAdd")}>
            <EntitySelect
              value={playerId}
              onValueChange={setPlayerId}
              placeholder={t("dashboard:teams.playerToAdd")}
              options={[
                ...freeRows.map((row) => ({
                  value: String(row.id),
                  label: `${rowUserDisplayName(row)} · ${t("dashboard:rows.freeAgent")}`,
                })),
                ...otherTeamRows.map((row) => ({
                  value: String(row.id),
                  label: `${rowUserDisplayName(row)} · ${String(row.team_name ?? teamIdOf(row) ?? "")}`,
                })),
              ]}
            />
          </FormField>
          {freeAgents.isLoading || allPlayers.isLoading ? <LoadingState /> : null}
          {!freeAgents.isLoading &&
          !allPlayers.isLoading &&
          freeRows.length === 0 &&
          otherTeamRows.length === 0 ? (
            <EmptyState title={t("dashboard:teams.emptyFreeAgents")} />
          ) : null}
          <Toolbar>
            <Button variant="outline" onClick={onClose}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button disabled={!playerId} loading={busy} onClick={() => void submit()}>
              {isMove ? t("dashboard:teams.changeTeam") : t("dashboard:teams.addPlayer")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
