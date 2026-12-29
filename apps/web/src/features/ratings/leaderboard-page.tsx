"use client"

import { Button, EmptyState, LoadingState, PageHeader, Segmented, Stack, Text, Toolbar } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useState } from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getLeaderboard } from "@/features/ratings/api"
import "@/features/ratings/ratings.css"

export function LeaderboardPage({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  const [period, setPeriod] = useState<"year" | "all">("year")
  const [page, setPage] = useState(1)
  const board = useQuery({ queryKey: ["leaderboard", period, page], queryFn: () => getLeaderboard(period, page) })
  const data = board.data
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1

  return (
    <Stack spacing="loose" className="ratings-page">
      <PageHeader title={t("userProfile.leaderboard")} description={t("userProfile.leaderboardHint")} />
      <Segmented
        value={period}
        aria-label={t("userProfile.leaderboard")}
        onValueChange={(value) => { setPeriod(value as "year" | "all"); setPage(1) }}
        options={[
          { value: "year", label: t("userProfile.thisYear") },
          { value: "all", label: t("userProfile.allTime") },
        ]}
      />
      {board.isLoading ? <LoadingState>{t("common.loading")}</LoadingState> : null}
      {board.isError ? <EmptyState title={t("userProfile.unavailable")} /> : null}
      {data && data.total === 0 ? <EmptyState title={t("userProfile.noRatings")} /> : null}
      {data?.items.map((row) => (
        <div key={row.userId} className="ratings-row">
          <span className="ratings-row__rank">{row.rank}</span>
          <EntityThumb src={row.avatarUrl} name={row.username} kind="avatar" />
          {row.osuId
            ? <Link className="ratings-row__name" href={`/${lng}/users/${row.osuId}`}>{row.username}</Link>
            : <span className="ratings-row__name">{row.username}</span>}
          <Text muted>{t("userProfile.record", { wins: row.wins, matches: row.matches })}</Text>
          <strong>{row.rating}</strong>
        </div>
      ))}
      {pages > 1 ? (
        <Toolbar>
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("userProfile.previous")}
          </Button>
          <Text muted>{page} / {pages}</Text>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {t("userProfile.next")}
          </Button>
        </Toolbar>
      ) : null}
    </Stack>
  )
}
