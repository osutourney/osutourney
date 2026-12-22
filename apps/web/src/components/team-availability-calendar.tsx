"use client"

import {
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  LoadingState,
  Stack,
  Text,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { AvailabilityHourGrid, type HourGridColumn } from "@/components/availability-hour-grid"
import { AvailabilityWeekNav, isPastAvailabilityColumn } from "@/components/availability-week-nav"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getTeamAvailabilityCalendar } from "@/features/sheets/api"
import {
  addDays,
  startOfWeekKey,
  todayKey,
  weekdayLabel,
  type AvailabilityStatus,
} from "@/lib/availability-grid"
import { asRecordArray } from "@/lib/format-record"
import "./team-availability-calendar.css"

type TeamCell = {
  viewKey: string
  startAt: string
  endAt: string
  color: string
  available: number
  negotiable: number
  unavailable: number
  players: Array<{
    player_id?: string
    user_id?: string
    name?: string
    status?: string
  }>
}

function statusFromCell(cell: TeamCell | undefined): AvailabilityStatus {
  if (!cell) return "unavailable"
  if (cell.color === "green" || cell.color === "blue") return "available"
  if (cell.color === "orange" || cell.color === "yellow") return "negotiable"
  return "unavailable"
}

function windowLabel(cell: TeamCell): string {
  const date = cell.viewKey.slice(0, 10)
  const hour = cell.viewKey.slice(11, 13)
  return `${date} ${hour}:00`
}

export function TeamAvailabilityCalendar({
  teamId,
  editionId,
}: {
  teamId?: string
  editionId?: string
}) {
  const { t, lng } = useSiteI18n()
  const [from, setFrom] = useState(() => startOfWeekKey(todayKey("UTC")))
  const [selected, setSelected] = useState<TeamCell | null>(null)
  const to = useMemo(() => addDays(from, 6), [from])
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(from, index)),
    [from],
  )

  const query = useQuery({
    queryKey: ["team-availability", teamId, editionId, from],
    enabled: Boolean(teamId),
    queryFn: () =>
      getTeamAvailabilityCalendar(teamId!, { from, to, viewTimezone: "UTC" }),
  })

  const cells = useMemo(() => {
    const map = new Map<string, TeamCell>()
    for (const raw of asRecordArray(query.data?.cells)) {
      const cell = raw as unknown as TeamCell
      if (cell.viewKey) map.set(cell.viewKey, cell)
    }
    return map
  }, [query.data])

  const columns = useMemo<HourGridColumn[]>(
    () => days.map((day) => ({ key: day, label: weekdayLabel(day, lng) })),
    [days, lng],
  )

  const recommendations = useMemo(() => {
    const good = [...cells.values()]
      .filter((cell) => statusFromCell(cell) === "available")
      .sort((a, b) => a.viewKey.localeCompare(b.viewKey))
    const windows: TeamCell[][] = []
    for (const cell of good) {
      const last = windows[windows.length - 1]
      const lastCell = last?.[last.length - 1]
      if (last && lastCell?.viewKey.slice(0, 10) === cell.viewKey.slice(0, 10)) {
        const lastHour = Number(lastCell.viewKey.slice(11, 13))
        const currentHour = Number(cell.viewKey.slice(11, 13))
        if (currentHour === lastHour + 1) {
          last.push(cell)
          continue
        }
      }
      windows.push([cell])
    }
    return windows.sort((a, b) => b.length - a.length).slice(0, 4)
  }, [cells])

  if (!teamId) {
    return (
      <Stack spacing="loose">
        <Text muted>{t("dashboard:availability.teamMissing")}</Text>
      </Stack>
    )
  }

  return (
    <Stack spacing="loose" className="team-availability">
      <AvailabilityWeekNav
        from={from}
        to={to}
        timeZone="UTC"
        onFromChange={setFrom}
        trailing={
          <Badge variant="outline">
            {cells.size} {t("dashboard:availability.cells")}
          </Badge>
        }
      />

      {recommendations.length ? (
        <Stack spacing="tight">
          <Text style={{ fontWeight: 600 }}>{t("dashboard:availability.bestWindows")}</Text>
          <div className="team-availability__recommendations">
            {recommendations.map((window) => (
              <Badge key={window[0]!.viewKey} variant="secondary">
                {windowLabel(window[0]!)} · {window.length}h
              </Badge>
            ))}
          </div>
        </Stack>
      ) : null}

      {query.isLoading ? (
        <LoadingState>{t("dashboard:availability.loading")}</LoadingState>
      ) : (
        <AvailabilityHourGrid
          columns={columns}
          statusAt={(columnKey, hour) => statusFromCell(cells.get(`${columnKey}-${hour}`))}
          isCellDisabled={(columnKey) => isPastAvailabilityColumn(columnKey, "UTC")}
          onCellClick={(columnKey, hour) => {
            if (isPastAvailabilityColumn(columnKey, "UTC")) return
            const cell = cells.get(`${columnKey}-${hour}`)
            if (cell) setSelected(cell)
          }}
        />
      )}

      <div className="availability-grid__legend">
        <span className="availability-grid__swatch availability-grid__swatch--available" />
        {t("dashboard:availability.teamGood")}
        <span className="availability-grid__swatch availability-grid__swatch--negotiable" />
        {t("dashboard:availability.teamPartial")}
        <span className="availability-grid__swatch availability-grid__swatch--unavailable" />
        {t("dashboard:availability.teamNone")}
      </div>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected ? windowLabel(selected) : ""}</DialogTitle>
          </DialogHeader>
          <Stack spacing="tight">
            <Text muted>
              {selected?.available ?? 0}/{selected?.unavailable ?? 0}/{selected?.negotiable ?? 0}{" "}
              {t("dashboard:availability.teamCounts")}
            </Text>
            {[...asRecordArray(selected?.players)].map((raw, index) => (
              <Text key={String(raw.user_id ?? raw.player_id ?? index)}>
                {String(raw.name ?? raw.user_id ?? raw.player_id ?? "—")} ·{" "}
                {String(raw.status ?? "—")}
              </Text>
            ))}
          </Stack>
        </DialogContent>
      </Dialog>
    </Stack>
  )
}
