"use client"

import { applyTieOrder, qualifyFromGroups, type GroupStageView } from '@osutourney/contracts/group-stage';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  IconButton,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconArrowDown, IconArrowUp } from "@tabler/icons-react"
import { useMutation } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { finalizeGroupStage } from "@/features/competition/api"
import { groupLabel } from "@/features/competition/group-label"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./group-stage.css"

type Tie = { bracket_id: number; group: string; team_ids: number[] }

/** Shows who qualifies, lets staff order the ties that matter and seeds the bracket. */
export function GroupCloseDialog({
  view,
  teamName,
  onClose,
  onClosed,
}: {
  view: GroupStageView
  teamName: (id: number) => string
  onClose: () => void
  onClosed: (view: GroupStageView) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [ties, setTies] = useState<Tie[]>(() =>
    view.groups.flatMap((group) =>
      group.bracket_id == null
        ? []
        : group.ties.map((team_ids) => ({ bracket_id: group.bracket_id!, group: group.name, team_ids }))))
  const [tiesChecked, setTiesChecked] = useState(false)
  const [allowPending, setAllowPending] = useState(false)
  const pending = view.groups.reduce((sum, group) => sum + group.pending, 0)

  const { winners, losers } = useMemo(
    () =>
      qualifyFromGroups({
        config: view.config!,
        tables: view.groups.map((group) =>
          ties.filter((tie) => tie.bracket_id === group.bracket_id)
            .reduce((rows, tie) => applyTieOrder(rows, tie.team_ids), group.rows)),
        bypass: view.bypass,
        seeds: [...view.bypass, ...view.entrants],
        double: view.double,
      }),
    [view, ties],
  )

  const move = (index: number, from: number, to: number) =>
    setTies((current) =>
      current.map((tie, i) => {
        if (i !== index) return tie
        const team_ids = [...tie.team_ids]
        const [team] = team_ids.splice(from, 1)
        team_ids.splice(to, 0, team!)
        return { ...tie, team_ids }
      }))

  const close = useMutation({
    mutationFn: () =>
      finalizeGroupStage(view.round_id, {
        closed: true,
        allowPending,
        // One order per group: the server applies it to every tie of that group.
        ties: [...new Set(ties.map((tie) => tie.bracket_id))].map((bracket_id) => ({
          bracket_id,
          team_ids: ties.filter((tie) => tie.bracket_id === bracket_id).flatMap((tie) => tie.team_ids),
        })),
      }),
    onSuccess: (next) => {
      onClosed(next)
      onClose()
    },
    onError: (error) => notify.error(error),
  })

  const seedList = (title: string, teams: number[]) => (
    <Stack spacing="tight">
      <Text style={{ fontWeight: 600 }}>{`${title} (${teams.length})`}</Text>
      <ol className="group-stage__seeds">
        {teams.map((team) => <li key={team}>{teamName(team)}</li>)}
      </ol>
    </Stack>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("dashboard:groups.close")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="loose">
          <Text muted>{t("dashboard:groups.closeBody")}</Text>

          {ties.map((tie, index) => (
            <Stack key={`${tie.bracket_id}-${index}`} spacing="tight">
              <Text style={{ fontWeight: 600 }}>
                {t("dashboard:groups.tieTitle", { group: groupLabel(t, tie.group) })}
              </Text>
              <Text muted>{t("dashboard:groups.tieHint")}</Text>
              <ol className="group-stage__list">
                {tie.team_ids.map((team, position) => (
                  <li key={team} className="group-stage__item">
                    <span className="group-stage__team">{teamName(team)}</span>
                    <IconButton
                      variant="ghost"
                      size="icon-sm"
                      disabled={position === 0}
                      aria-label={t("dashboard:groups.moveUp", { team: teamName(team) })}
                      onClick={() => move(index, position, position - 1)}
                    >
                      <IconArrowUp size={16} />
                    </IconButton>
                    <IconButton
                      variant="ghost"
                      size="icon-sm"
                      disabled={position === tie.team_ids.length - 1}
                      aria-label={t("dashboard:groups.moveDown", { team: teamName(team) })}
                      onClick={() => move(index, position, position + 1)}
                    >
                      <IconArrowDown size={16} />
                    </IconButton>
                  </li>
                ))}
              </ol>
            </Stack>
          ))}
          {ties.length > 0 ? (
            <label className="group-stage__check">
              <Checkbox checked={tiesChecked} onCheckedChange={(next) => setTiesChecked(next === true)} />
              <span>{t("dashboard:groups.tiesConfirmed")}</span>
            </label>
          ) : null}

          <div className="group-stage__sides">
            {seedList(view.double ? t("dashboard:groups.toWinners") : t("dashboard:groups.qualified"), winners)}
            {view.double ? seedList(t("dashboard:groups.toLosers"), losers) : null}
          </div>

          {pending > 0 ? (
            <label className="group-stage__check">
              <Checkbox checked={allowPending} onCheckedChange={(next) => setAllowPending(next === true)} />
              <span>{t("dashboard:groups.allowPending", { count: pending })}</span>
            </label>
          ) : null}

          <Toolbar>
            <Button variant="outline" onClick={onClose}>{t("dashboard:common.cancel")}</Button>
            <Button
              disabled={(ties.length > 0 && !tiesChecked) || (pending > 0 && !allowPending)}
              loading={close.isPending}
              onClick={() => close.mutate()}
            >
              {t("dashboard:groups.closeConfirm")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
