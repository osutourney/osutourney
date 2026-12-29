"use client"

import {
  Button,
  Input,
  Stack,
  Switch,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useId, useState } from "react"
import { LobbyManualScoreForm } from "@/features/competition/lobby-manual-score-form"
import { importOsuScores } from "@/features/competition/api"
import { parseOsuMatchId } from "@/features/competition/node-utils"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import "./lobby-import-scores.css"

/**
 * Score import for one lobby: osu! MP link / id, plus an inline per-player manual form.
 */
export function LobbyImportScores({
  lobbyId,
  editionId,
  matchId,
  freemodEnabled = false,
  defaultMatchId = "",
  onImported,
}: {
  lobbyId: string
  editionId: string
  matchId: string
  freemodEnabled?: boolean
  defaultMatchId?: string
  onImported?: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const linkOnlyId = useId()
  const [mpInput, setMpInput] = useState(defaultMatchId)
  const [linkOnly, setLinkOnly] = useState(false)
  const [busy, setBusy] = useState(false)

  async function importFromMp() {
    const osuMatchId = parseOsuMatchId(mpInput)
    if (!osuMatchId) {
      notify.error(t("dashboard:competitionFlow.import.invalidMp"))
      return
    }
    setBusy(true)
    try {
      await importOsuScores(lobbyId, { osuMatchId, ...(linkOnly ? { linkOnly: true } : {}) })
      notify.success(t("dashboard:lobby.importQueued"))
      onImported?.()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="lobby-import-scores">
      <Stack spacing="tight" className="lobby-import-scores__section">
        <Text style={{ fontWeight: 600 }}>{t("dashboard:competitionFlow.import.tabMp")}</Text>
        <FormField
          label={t("dashboard:competitionFlow.import.mpLabel")}
          description={t("dashboard:competitionFlow.import.mpHint")}
        >
          <Input
            value={mpInput}
            onChange={(e) => setMpInput(e.target.value)}
            placeholder="https://osu.ppy.sh/community/matches/123456789"
          />
        </FormField>
        <div className="lobby-import-scores__check">
          <Switch id={linkOnlyId} checked={linkOnly} onCheckedChange={setLinkOnly} />
          <label htmlFor={linkOnlyId}>{t("dashboard:competitionFlow.import.linkOnly")}</label>
        </div>
        <Toolbar>
          <Button size="sm" disabled={!mpInput.trim() || busy} loading={busy} onClick={() => void importFromMp()}>
            {t("dashboard:competitionFlow.import.submitMp")}
          </Button>
        </Toolbar>
      </Stack>

      <Stack spacing="tight" className="lobby-import-scores__section">
        <Text style={{ fontWeight: 600 }}>{t("dashboard:competitionFlow.import.tabManual")}</Text>
        <LobbyManualScoreForm
          editionId={editionId}
          matchId={matchId}
          freemodEnabled={freemodEnabled}
          onSaved={onImported}
        />
      </Stack>
    </div>
  )
}
