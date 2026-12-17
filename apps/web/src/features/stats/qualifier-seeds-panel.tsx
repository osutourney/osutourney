"use client"

import { useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import {
  Panel,
  Stack,
  Stat,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { DataTable } from "@/components/data-table"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getQualifierSeeds } from "@/features/stats/api"
import { toEntityId } from "@/lib/public-id"
import "./qualifier-seeds-panel.css"

/** Staff leaderboard built from qualifier standings stored on lobbies. */
export function QualifierSeedsPanel({
  editionId,
  fixedRoundId,
}: {
  editionId: number
  /** When set the panel is pinned to one round and hides the round selector. */
  fixedRoundId?: number
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [pickedRoundId, setRoundId] = useState("")
  const roundId = fixedRoundId == null ? pickedRoundId : String(fixedRoundId)

  const seeds = useQuery({
    queryKey: ["qualifier-seeds", editionId, roundId],
    queryFn: () =>
      getQualifierSeeds(editionId, roundId ? toEntityId(roundId) : undefined),
  })

  useEffect(() => {
    if (seeds.isError) notify.error(seeds.error)
  }, [seeds.isError, seeds.error, notify])

  const rows = useMemo(() => seeds.data?.rows ?? [], [seeds.data])
  const roundOptions = useMemo(
    () => [
      { value: "all", label: t("dashboard:stats.allRounds") },
      ...(seeds.data?.rounds ?? []).map((round) => ({
        value: String(round.id),
        label: round.name,
      })),
    ],
    [seeds.data, t],
  )
  const qualified = rows.filter((row) => row.advances).length
  const provisional = rows.some((row) => row.provisional)
  const topN = rows.find((row) => row.top_n != null)?.top_n ?? null

  return (
    <Stack spacing="loose">
      <Panel>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>
            {t("dashboard:stats.qualifierSeeds")}
          </Text>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="loose">
            <Text muted>{t("dashboard:stats.qualifierSeedsHint")}</Text>
            <Toolbar className="qualifier-seeds__toolbar">
              {fixedRoundId == null ? (
                <FormField
                  className="qualifier-seeds__filter"
                  label={t("dashboard:stats.selectRound")}
                  description={t("dashboard:stats.selectRoundHint")}
                >
                  <EntitySelect
                    value={roundId || "all"}
                    options={roundOptions}
                    placeholder={t("dashboard:stats.allRounds")}
                    onValueChange={(next) => setRoundId(next === "all" ? "" : next ?? "")}
                  />
                </FormField>
              ) : null}
              {provisional ? (
                <StatusChip
                  kind="round"
                  status="ongoing"
                  label={t("dashboard:stats.provisional")}
                />
              ) : null}
              {topN != null ? (
                <StatusChip
                  kind="round"
                  status="finished"
                  label={`${t("dashboard:stats.advancementTopN")}: ${topN}`}
                />
              ) : null}
            </Toolbar>
            <div className="qualifier-seeds__summary">
              <Stat
                label={t("dashboard:stats.colRank")}
                value={seeds.isLoading ? "…" : rows.length}
                size="sm"
              />
              <Stat
                label={t("dashboard:stats.advances")}
                value={seeds.isLoading ? "…" : qualified}
                size="sm"
              />
            </div>
            <DataTable
              loading={seeds.isLoading}
              error={seeds.isError ? String(seeds.error) : null}
              rows={rows}
              wrapClassName="dash-table-wrap--scroll"
              emptyTitle={t("dashboard:stats.emptyQualifierSeeds")}
              rowKey={(row) => row.id}
              columns={[
                {
                  key: "rank",
                  header: t("dashboard:stats.colRank"),
                  cell: (row) => row.rank,
                },
                {
                  key: "team",
                  header: t("dashboard:stats.colTeam"),
                  cell: (row) => row.team_name ?? "—",
                },
                {
                  key: "player",
                  header: t("dashboard:stats.colPlayer"),
                  cell: (row) => row.username ?? row.osu_id ?? "—",
                },
                {
                  key: "seed",
                  header: t("dashboard:stats.colSeed"),
                  cell: (row) => row.seed ?? "—",
                },
                {
                  key: "score",
                  header: t("dashboard:stats.colScore"),
                  cell: (row) => row.score.toLocaleString(),
                },
                {
                  key: "maps",
                  header: t("dashboard:stats.colMaps"),
                  cell: (row) => row.maps_played,
                },
                {
                  key: "round",
                  header: t("dashboard:stats.colRound"),
                  cell: (row) => row.round_name ?? "—",
                },
                {
                  key: "lobby",
                  header: t("dashboard:stats.colLobby"),
                  cell: (row) => row.lobby_name,
                },
                {
                  key: "advances",
                  header: t("dashboard:stats.colAdvances"),
                  cell: (row) => (
                    <StatusChip
                      kind="team"
                      status={row.advances ? "accepted" : "pending"}
                      label={
                        row.advances
                          ? t("dashboard:stats.advances")
                          : t("dashboard:stats.doesNotAdvance")
                      }
                    />
                  ),
                },
              ]}
            />
          </Stack>
        </Panel.Body>
      </Panel>
    </Stack>
  )
}
