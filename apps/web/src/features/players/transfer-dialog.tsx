"use client"

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useState } from "react"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { rowUserDisplayName } from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { transferPlayer } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { type Row, teamIdOf } from "@/features/players/players-model"

export function TransferDialog({
  player,
  onClose,
  onDone,
}: {
  player: Row | null
  onClose: () => void
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const [teamId, setTeamId] = useState("")
  const [teamLabel, setTeamLabel] = useState("")
  const [asReserve, setAsReserve] = useState(false)

  async function transfer() {
    if (!player || !teamId) return
    const from =
      teamIdOf(player) == null
        ? t("dashboard:rows.freeAgent")
        : String(player.team_name ?? player.teamName ?? teamIdOf(player) ?? "")
    const ok = await feedback.confirm({
      title: t("dashboard:teams.changeTeamTitle", { name: rowUserDisplayName(player) }),
      description: t("dashboard:teams.changeTeamBody", { from, to: teamLabel || teamId }),
    })
    if (!ok) return
    try {
      await transferPlayer({ player_id: String(player.id), to_team_id: teamId, as_reserve: asReserve })
      notify.success(t("dashboard:players.playerTransferred"))
      onDone()
      onClose()
    } catch (e) {
      notify.error(e)
    }
  }

  return (
    <Dialog open={player !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("dashboard:players.transferTitle", { name: player ? rowUserDisplayName(player) : "" })}
          </DialogTitle>
        </DialogHeader>
        <Stack spacing="loose">
          <CatalogSearch
            resource="teams"
            placeholder={t("dashboard:players.destinationTeam")}
            valueLabel={teamLabel}
            onSelect={(item) => {
              setTeamId(item.id)
              setTeamLabel(String(item.label ?? item.name ?? item.id))
            }}
          />
          <label className="discord-setup-editor__row" style={{ border: "none", padding: 0 }}>
            <Checkbox
              checked={asReserve}
              onCheckedChange={(checked) => setAsReserve(checked === true)}
            />
            <Text>{t("dashboard:players.asReserve")}</Text>
          </label>
          <Toolbar>
            <Button variant="outline" onClick={onClose}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button disabled={!teamId} onClick={() => transfer()}>
              {t("dashboard:rowMenu.transfer")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
