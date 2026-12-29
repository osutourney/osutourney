"use client"

import { drawGroups, groupSlots, type GroupStageView } from '@osutourney/contracts/group-stage';
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { useNotify } from "@/components/notify/toast"
import { drawGroupStage } from "@/features/competition/api"
import { groupLabel } from "@/features/competition/group-label"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./group-stage.css"

/** Staff places every team by hand, starting from the current groups or a draw by seed. */
export function GroupDrawDialog({
  view,
  teamName,
  onClose,
  onSaved,
}: {
  view: GroupStageView
  teamName: (id: number) => string
  onClose: () => void
  onSaved: (view: GroupStageView) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const slots = groupSlots(view.config!)
  const [groupOf, setGroupOf] = useState<Map<number, number>>(() => {
    const current = view.groups.filter((group) => group.bracket_id != null)
      .map((group) => group.rows.map((row) => row.teamId))
    const start = current.length === slots.length
      ? current
      : drawGroups({ ...view.config!, draw: "snake" }, view.entrants)
    return new Map(start.flatMap((teams, index) => teams.map((team) => [team, index] as const)))
  })
  // `entrants` keeps the seed order inside every group.
  const groups = slots.map((slot) => view.entrants.filter((team) => groupOf.get(team) === slot.index))
  const incomplete = groups.some((teams) => teams.length < 2) || view.entrants.some((team) => !groupOf.has(team))

  const save = useMutation({
    mutationFn: () => drawGroupStage(view.round_id, groups),
    onSuccess: (next) => {
      onSaved(next)
      onClose()
    },
    onError: (error) => notify.error(error),
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("dashboard:groups.editDraw")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          <Text muted>{t("dashboard:groups.editDrawHint")}</Text>
          <Text muted>
            {slots.map((slot) => `${groupLabel(t, slot.name)}: ${groups[slot.index]!.length}`).join(" · ")}
          </Text>
          <ul className="group-stage__list">
            {view.entrants.map((team, index) => (
              <li key={team} className="group-stage__item">
                <span className="group-stage__rank">{index + 1}</span>
                <span className="group-stage__team">{teamName(team)}</span>
                <EntitySelect
                  size="sm"
                  aria-label={teamName(team)}
                  value={groupOf.has(team) ? String(groupOf.get(team)) : null}
                  options={slots.map((slot) => ({ value: String(slot.index), label: groupLabel(t, slot.name) }))}
                  onValueChange={(next) => next && setGroupOf((current) => new Map(current).set(team, Number(next)))}
                />
              </li>
            ))}
          </ul>
          {incomplete ? <Text className="toast--error">{t("dashboard:groups.drawIncomplete")}</Text> : null}
          <Toolbar>
            <Button variant="outline" onClick={onClose}>{t("dashboard:common.cancel")}</Button>
            <Button disabled={incomplete} loading={save.isPending} onClick={() => save.mutate()}>
              {t("dashboard:common.save")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
