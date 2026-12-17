import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import {
  playerDisplayName,
  type RefereeRemoteClient,
  type RemoteBeatmap,
  type RemotePlayer,
} from "../../lib/remote-api"

type PlayerInput = { score: string; acc: string; combo: string }

const NONE = "__none__"
const AUTO = "__auto__"

type ManualScoreDialogProps = {
  t: (key: RefereeMessageKey) => string
  remote: RefereeRemoteClient
  matchId: string
  redTeamId?: string
  redTeamName: string
  blueTeamId?: string
  blueTeamName: string
  redRoster: RemotePlayer[]
  blueRoster: RemotePlayer[]
  beatmaps: RemoteBeatmap[]
  onSaved?: () => void
}

export function ManualScoreDialog({
  t,
  remote,
  matchId,
  redTeamId,
  redTeamName,
  blueTeamId,
  blueTeamName,
  redRoster,
  blueRoster,
  beatmaps,
  onSaved,
}: ManualScoreDialogProps) {
  const [open, setOpen] = useState(false)
  const [mapIndex, setMapIndex] = useState("0")
  const [beatmapId, setBeatmapId] = useState(NONE)
  const [winnerTeamId, setWinnerTeamId] = useState(AUTO)
  const [inputs, setInputs] = useState<Record<string, PlayerInput>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sides = [
    { id: redTeamId, name: redTeamName, roster: redRoster },
    { id: blueTeamId, name: blueTeamName, roster: blueRoster },
  ].filter((s) => s.roster.length > 0 || s.id)

  function updateInput(playerId: string, field: keyof PlayerInput, value: string) {
    setInputs((prev) => ({
      ...prev,
      [playerId]: {
        score: prev[playerId]?.score ?? "",
        acc: prev[playerId]?.acc ?? "",
        combo: prev[playerId]?.combo ?? "",
        [field]: value,
      },
    }))
  }

  async function handleSubmit() {
    setBusy(true)
    setError(null)
    try {
      const teamTotals = new Map<string, number>()
      const allPlayers: { player: RemotePlayer; teamId?: string }[] = [
        ...redRoster.map((player) => ({ player, teamId: redTeamId })),
        ...blueRoster.map((player) => ({ player, teamId: blueTeamId })),
      ]

      for (const { player, teamId } of allPlayers) {
        const rawScore = Number(inputs[String(player.id)]?.score ?? 0)
        if (teamId && Number.isFinite(rawScore) && rawScore > 0) {
          teamTotals.set(teamId, (teamTotals.get(teamId) ?? 0) + Math.round(rawScore))
        }
      }

      let resolvedWinner: string | null = winnerTeamId === AUTO ? null : winnerTeamId
      if (!resolvedWinner && teamTotals.size > 0) {
        resolvedWinner = [...teamTotals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
      }
      const winningTotal = resolvedWinner
        ? (teamTotals.get(resolvedWinner) ?? 0)
        : Math.max(0, ...teamTotals.values())

      const idx = Math.max(0, Number.isFinite(Number(mapIndex)) ? Math.round(Number(mapIndex)) : 0)

      const created = await remote.upsertMatchScore({
        match_id: matchId,
        beatmap_id: beatmapId === NONE ? null : beatmapId,
        index: idx,
        team_id: resolvedWinner,
        score: winningTotal,
        mods: [],
        won: Boolean(resolvedWinner),
        details: { manual: true },
      })

      const matchScoreId = created?.id != null ? String(created.id) : null
      if (matchScoreId) {
        for (const { player } of allPlayers) {
          const pid = String(player.id)
          const entry = inputs[pid]
          const score = Math.round(Number(entry?.score ?? 0))
          if (!Number.isFinite(score) || score <= 0) continue
          const accPct = Number(entry?.acc ?? "")
          const accuracy =
            entry?.acc && Number.isFinite(accPct)
              ? Math.max(0, Math.min(10000, Math.round(accPct * 100)))
              : null
          const comboVal = Number(entry?.combo ?? "")
          const combo =
            entry?.combo && Number.isFinite(comboVal) && comboVal >= 0
              ? Math.round(comboVal)
              : null

          await remote.upsertPlayerScore({
            match_score_id: matchScoreId,
            player_id: pid,
            score,
            accuracy,
            combo,
            statistics: { staffOverride: true, manual: true },
          })
        }
      }

      for (const [tid, total] of teamTotals.entries()) {
        await remote.upsertTeamScore({
          match_id: matchId,
          team_id: tid,
          score: total,
          won: tid === resolvedWinner,
          details: { manual: true },
        })
      }

      setOpen(false)
      setInputs({})
      setMapIndex(String(idx + 1))
      onSaved?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("manualScoreFailed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {t("manualScore")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("manualScoreTitle")}</DialogTitle>
            <DialogDescription>{t("manualScoreBody")}</DialogDescription>
          </DialogHeader>

          <Stack spacing="loose">
            <div style={{ display: "grid", gridTemplateColumns: "100px 1fr", gap: "var(--space-2)" }}>
              <Input
                type="number"
                min={0}
                value={mapIndex}
                onChange={(e) => setMapIndex(e.target.value)}
                placeholder={t("mapIndex")}
              />
              <Select value={beatmapId} onValueChange={(v) => setBeatmapId(v ?? NONE)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("manualScoreNoBeatmap")}</SelectItem>
                  {beatmaps.map((bm) => (
                    <SelectItem key={String(bm.id)} value={String(bm.id)}>
                      {bm.slot ? `[${bm.slot}] ` : ""}
                      {bm.title ?? bm.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Select value={winnerTeamId} onValueChange={(v) => setWinnerTeamId(v ?? AUTO)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUTO}>{t("manualScoreAutoWinner")}</SelectItem>
                {redTeamId ? <SelectItem value={redTeamId}>{redTeamName}</SelectItem> : null}
                {blueTeamId ? <SelectItem value={blueTeamId}>{blueTeamName}</SelectItem> : null}
              </SelectContent>
            </Select>

            {sides.map((side) => (
              <Stack key={side.name} spacing="tight">
                <Text style={{ fontWeight: 600 }}>{side.name}</Text>
                {side.roster.map((p) => {
                  const pid = String(p.id)
                  const row = inputs[pid] ?? { score: "", acc: "", combo: "" }
                  return (
                    <div
                      key={pid}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 110px 76px 76px",
                        gap: "var(--space-2)",
                        alignItems: "center",
                      }}
                    >
                      <Text>{playerDisplayName(p)}</Text>
                      <Input
                        type="number"
                        min={0}
                        placeholder={t("scorePlaceholder")}
                        value={row.score}
                        onChange={(e) => updateInput(pid, "score", e.target.value)}
                      />
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        placeholder={t("accPlaceholder")}
                        value={row.acc}
                        onChange={(e) => updateInput(pid, "acc", e.target.value)}
                      />
                      <Input
                        type="number"
                        min={0}
                        placeholder={t("comboPlaceholder")}
                        value={row.combo}
                        onChange={(e) => updateInput(pid, "combo", e.target.value)}
                      />
                    </div>
                  )
                })}
              </Stack>
            ))}

            {error ? <Text style={{ color: "var(--destructive)" }}>{error}</Text> : null}
          </Stack>

          <Toolbar>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={busy} onClick={() => void handleSubmit()}>
              {t("save")}
            </Button>
          </Toolbar>
        </DialogContent>
      </Dialog>
    </>
  )
}
