"use client"

import { toEntityId } from "@/lib/public-id"
import { rowsOf } from "@/lib/paged-list"
import {
  Button,
  Checkbox,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SlotChip,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQueries, useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import {
  getMatch,
  listMatchScores,
  upsertMatchScore,
  upsertPlayerScore,
} from "@/features/competition/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { listMappoolBeatmaps, listMappools } from "@/features/mappool/api"
import { listPlayers, listTeams } from "@/features/dashboard/api"
import { asRecord } from "@/lib/format-record"
import "./lobby-import-scores.css"

const FREE_MODS = ["HD", "HR", "EZ", "DT", "HT", "FL", "NF"] as const

function strId(row: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    if (row[key] != null && String(row[key]).trim() !== "") return String(row[key])
  }
  return null
}

/**
 * Inline staff form: one player score per submit (slot → player → score/acc/combo → optional FM mods).
 */
export function LobbyManualScoreForm({
  editionId,
  matchId,
  freemodEnabled = false,
  onSaved,
}: {
  editionId: string
  matchId: string
  freemodEnabled?: boolean
  onSaved?: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [beatmapId, setBeatmapId] = useState("")
  const [playerId, setPlayerId] = useState("")
  const [score, setScore] = useState("")
  const [acc, setAcc] = useState("")
  const [combo, setCombo] = useState("")
  const [mods, setMods] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const matchQuery = useQuery({
    queryKey: ["manual-score-match", matchId],
    queryFn: () => getMatch(matchId),
    enabled: Boolean(matchId),
  })
  const existingScoresQuery = useQuery({
    queryKey: ["manual-score-existing", matchId],
    queryFn: () => listMatchScores(matchId),
    enabled: Boolean(matchId),
  })
  const teamsQuery = useQuery({
    queryKey: ["teams", editionId],
    queryFn: () => listTeams({ edition_id: editionId }),
  })
  const playersQuery = useQuery({
    queryKey: ["players", editionId],
    queryFn: () => listPlayers({ edition_id: editionId }),
  })
  const mappoolsQuery = useQuery({
    queryKey: ["mappools", editionId],
    queryFn: () => listMappools(editionId),
  })

  const match = asRecord(matchQuery.data) ?? {}
  const homeTeamId = strId(match, "home_team_id", "homeTeamId")
  const awayTeamId = strId(match, "away_team_id", "awayTeamId")

  const matchTeams = useMemo(() => {
    const all = rowsOf(teamsQuery.data)
    const ids = new Set([homeTeamId, awayTeamId].filter(Boolean))
    return ids.size > 0 ? all.filter((tm) => ids.has(String(tm.id))) : all.slice(0, 2)
  }, [teamsQuery.data, homeTeamId, awayTeamId])

  const rosterPlayers = useMemo(() => {
    const all = rowsOf(playersQuery.data)
    const teamIds = new Set(matchTeams.map((tm) => String(tm.id)))
    return all.filter((p) => {
      const tid = strId(p, "team_id", "teamId")
      return tid ? teamIds.has(tid) : false
    })
  }, [playersQuery.data, matchTeams])

  // The pool list carries no maps: they are read pool by pool.
  const beatmaps = useQueries({
    queries: rowsOf(mappoolsQuery.data).map((pool) => ({
      queryKey: ["mappool-beatmaps", pool.id],
      queryFn: () => listMappoolBeatmaps(String(pool.id)),
    })),
  }).flatMap((query) =>
    rowsOf(query.data).map((bm) => {
      const slot = bm.slot.trim()
      const title = String(bm.title ?? bm.osuBeatmapId)
      return { id: String(bm.id), slot, label: slot ? `${slot} · ${title}` : title }
    }),
  )

  function toggleMod(mod: string) {
    setMods((current) =>
      current.includes(mod) ? current.filter((item) => item !== mod) : [...current, mod],
    )
  }

  async function handleSubmit() {
    if (!beatmapId) {
      notify.error(t("dashboard:competitionFlow.import.manualScorePickSlot"))
      return
    }
    if (!playerId) {
      notify.error(t("dashboard:competitionFlow.import.manualScoreNeedPlayer"))
      return
    }
    const scoreValue = Math.round(Number(score))
    if (!Number.isFinite(scoreValue) || scoreValue < 0) {
      notify.error(t("dashboard:competitionFlow.import.manualScoreNeedScore"))
      return
    }

    setBusy(true)
    try {
      const player = rosterPlayers.find((row) => String(row.id) === playerId)
      const teamId = player ? strId(player, "team_id", "teamId") : null
      const existing = rowsOf(existingScoresQuery.data)
      // The map has one row per team, all with the same index.
      const played = existing.filter((row) => String(row.beatmap_id ?? "") === beatmapId)
      const forTeam = played.find((row) => String(row.team_id ?? "") === String(teamId ?? ""))
      const idx =
        typeof played[0]?.index === "number"
          ? played[0].index
          : existing.length > 0
            ? Math.max(...existing.map((row) => Number(row.index) || 0)) + 1
            : 0

      let matchScoreId = forTeam?.id != null ? String(forTeam.id) : null
      if (!matchScoreId) {
        const created = (await upsertMatchScore({
          match_id: toEntityId(matchId),
          beatmap_id: beatmapId ? toEntityId(beatmapId) : null,
          index: idx,
          team_id: teamId ? toEntityId(teamId) : null,
          score: scoreValue,
          mods: freemodEnabled ? mods : [],
          won: false,
          details: { manual: true },
        })) as { id?: string | number }
        matchScoreId = created?.id != null ? String(created.id) : null
      }
      if (!matchScoreId) throw new Error("match score missing id")

      const accPct = Number(acc)
      const accuracy =
        acc.trim() && Number.isFinite(accPct)
          ? Math.round(Math.max(0, Math.min(100, accPct)) * 10_000)
          : null
      const comboVal = Number(combo)
      const comboOut =
        combo.trim() && Number.isFinite(comboVal) && comboVal >= 0 ? Math.round(comboVal) : null

      await upsertPlayerScore({
        match_score_id: toEntityId(matchScoreId),
        player_id: toEntityId(playerId),
        score: scoreValue,
        accuracy,
        combo: comboOut,
        statistics: {
          staffOverride: true,
          manual: true,
          ...(freemodEnabled && mods.length ? { mods } : {}),
        },
      })

      notify.success(t("dashboard:competitionFlow.import.manualScoreSaved"))
      setPlayerId("")
      setScore("")
      setAcc("")
      setCombo("")
      setMods([])
      await existingScoresQuery.refetch()
      onSaved?.()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy(false)
    }
  }

  const canSubmit = Boolean(beatmapId && playerId && score.trim())

  return (
    <Stack spacing="tight" className="lobby-import-scores__form">
      <Text muted>{t("dashboard:competitionFlow.import.manualScoreHint")}</Text>
      <div className="lobby-import-scores__fields">
        <FormField label={t("dashboard:competitionFlow.import.manualScoreSlot")}>
          <Select
            value={beatmapId || null}
            onValueChange={(next) => setBeatmapId(next ?? "")}
          >
            <SelectTrigger>
              <SelectValue placeholder={t("dashboard:competitionFlow.import.manualScorePickSlot")} />
            </SelectTrigger>
            <SelectContent>
              {beatmaps.map((bm) => (
                <SelectItem key={bm.id} value={bm.id}>
                  {bm.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label={t("dashboard:competitionFlow.import.manualScorePlayer")}>
          <Select value={playerId || null} onValueChange={(next) => setPlayerId(next ?? "")}>
            <SelectTrigger>
              <SelectValue placeholder={t("dashboard:competitionFlow.import.manualScorePickPlayer")} />
            </SelectTrigger>
            <SelectContent>
              {rosterPlayers.map((p) => (
                <SelectItem key={String(p.id)} value={String(p.id)}>
                  {String(p.osuUsername ?? p.username ?? p.id)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label={t("dashboard:competitionFlow.import.manualScorePlayerScore")}>
          <Input
            type="number"
            min={0}
            value={score}
            onChange={(e) => setScore(e.target.value)}
          />
        </FormField>
        <FormField label={t("dashboard:competitionFlow.import.manualScorePlayerAcc")}>
          <Input
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={acc}
            onChange={(e) => setAcc(e.target.value)}
          />
        </FormField>
        <FormField label={t("dashboard:competitionFlow.import.manualScorePlayerCombo")}>
          <Input
            type="number"
            min={0}
            value={combo}
            onChange={(e) => setCombo(e.target.value)}
          />
        </FormField>
      </div>

      {freemodEnabled ? (
        <div className="lobby-import-scores__mods">
          <Text muted>{t("dashboard:competitionFlow.import.manualScoreMods")}</Text>
          <div className="lobby-import-scores__mod-list">
            {FREE_MODS.map((mod) => {
              const checked = mods.includes(mod)
              return (
                <label key={mod} className="lobby-import-scores__mod">
                  <Checkbox checked={checked} onCheckedChange={() => toggleMod(mod)} />
                  <SlotChip slot={mod} size="xs" />
                </label>
              )
            })}
          </div>
        </div>
      ) : null}

      <Toolbar>
        <Button size="sm" disabled={!canSubmit || busy} loading={busy} onClick={() => void handleSubmit()}>
          {t("dashboard:competitionFlow.import.manualScoreSubmit")}
        </Button>
      </Toolbar>
    </Stack>
  )
}
