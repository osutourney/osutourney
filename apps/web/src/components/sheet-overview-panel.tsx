"use client"

import { Stack } from "@osutourney/ui"
import { DataTable } from "@/components/data-table"
import { RecordDetail } from "@/components/record-detail"
import { asRecordArray, formatCell } from "@/lib/format-record"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { parseLineupEntries } from "@/features/sheets/lineup-utils"

export function SheetOverviewPanel({ data }: { data: Record<string, unknown> | undefined }) {
  const { t } = useSiteI18n()

  if (!data) {
    return null
  }

  const votes = asRecordArray(data.votes)
  const comforts = asRecordArray(data.comforts)
  const comments = asRecordArray(data.comments)
  const marks = asRecordArray(data.marks)
  const lineupRows = parseLineupEntries(data.lineup).map((entry, index) => ({
    id: `${entry.beatmap_id || entry.beatmapSlot}-${index}`,
    slot: entry.beatmapSlot,
    title: entry.beatmapTitle,
    starters: entry.starter_player_ids.join(", "),
    subs: entry.substitute_player_ids.join(", "),
  }))

  return (
    <Stack spacing="loose">
      <RecordDetail
        title={t("dashboard:sheets.overviewSheet")}
        data={data}
        fields={["id", "name", "team_id", "teamId", "round_id", "roundId", "edition_id", "editionId"]}
      />
      <DataTable
        rows={votes}
        emptyTitle={t("dashboard:sheets.overviewVotesEmpty")}
        columns={[
          {
            key: "player",
            header: t("dashboard:sheets.colPlayer"),
            cell: (row) => formatCell(row.player_id ?? row.playerId),
          },
          {
            key: "beatmap",
            header: t("dashboard:sheets.colBeatmap"),
            cell: (row) => formatCell(row.beatmap_id ?? row.beatmapId),
          },
          {
            key: "vote",
            header: t("dashboard:sheets.colVote"),
            cell: (row) => formatCell(row.vote),
          },
        ]}
      />
      <DataTable
        rows={comforts}
        emptyTitle={t("dashboard:sheets.overviewComfortsEmpty")}
        columns={[
          {
            key: "player",
            header: t("dashboard:sheets.colPlayer"),
            cell: (row) => formatCell(row.player_id ?? row.playerId),
          },
          {
            key: "beatmap",
            header: t("dashboard:sheets.colBeatmap"),
            cell: (row) => formatCell(row.beatmap_id ?? row.beatmapId),
          },
          {
            key: "comfort",
            header: t("dashboard:sheets.colComfort"),
            cell: (row) => formatCell(row.comfort),
          },
        ]}
      />
      <DataTable
        rows={marks}
        emptyTitle={t("dashboard:sheets.overviewMarksEmpty")}
        columns={[
          {
            key: "beatmap",
            header: t("dashboard:sheets.colBeatmap"),
            cell: (row) => formatCell(row.beatmap_id ?? row.beatmapId),
          },
          {
            key: "mark",
            header: t("dashboard:sheets.colMark"),
            cell: (row) => formatCell(row.mark),
          },
        ]}
      />
      <DataTable
        rows={comments}
        emptyTitle={t("dashboard:sheets.overviewCommentsEmpty")}
        columns={[
          {
            key: "player",
            header: t("dashboard:sheets.colPlayer"),
            cell: (row) => formatCell(row.player_id ?? row.playerId),
          },
          {
            key: "body",
            header: t("dashboard:sheets.colComment"),
            cell: (row) => formatCell(row.body ?? row.text ?? row.comment),
          },
        ]}
      />
      <DataTable
        rows={lineupRows}
        emptyTitle={t("dashboard:sheets.overviewLineupEmpty")}
        columns={[
          {
            key: "slot",
            header: t("dashboard:sheets.colSlot"),
            cell: (row) => formatCell(row.slot),
          },
          {
            key: "title",
            header: t("dashboard:sheets.map"),
            cell: (row) => formatCell(row.title),
          },
          {
            key: "starters",
            header: t("dashboard:sheets.starters"),
            cell: (row) => formatCell(row.starters),
          },
          {
            key: "subs",
            header: t("dashboard:sheets.substitutes"),
            cell: (row) => formatCell(row.subs),
          },
        ]}
      />
    </Stack>
  )
}