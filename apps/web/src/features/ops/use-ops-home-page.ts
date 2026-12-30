"use client"

import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { getOpsOverview, opsDirectory } from "@/features/ops/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecordArray } from "@/lib/format-record"
import { asPagedList } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { type DirectoryPayload } from "@/features/ops/ops-home-model"

export function useOpsHomePage() {
  const { lng, t } = useSiteI18n()
  const [q, setQ] = useState("")
  const tournamentsPage = useListPage("tpage")
  const editionsPage = useListPage("epage")
  const usersPage = useListPage("upage")
  const overview = useQuery({ queryKey: ["ops-overview"], queryFn: getOpsOverview })
  const directory = useQuery({
    queryKey: [
      "ops-directory",
      q,
      tournamentsPage.page,
      editionsPage.page,
      usersPage.page,
      tournamentsPage.limit,
    ],
    queryFn: () =>
      opsDirectory(q, {
        page: "1",
        limit: String(tournamentsPage.limit),
        tpage: String(tournamentsPage.page),
        epage: String(editionsPage.page),
        upage: String(usersPage.page),
      }),
  })

  const data = (overview.data ?? {}) as Record<string, unknown>
  const dir = (directory.data ?? {}) as DirectoryPayload
  const tournamentPage = useMemo(
    () => asPagedList(dir.meta?.tournaments ? { items: asRecordArray(dir.tournaments), meta: dir.meta.tournaments } : dir.tournaments, tournamentsPage.limit),
    [dir.meta, dir.tournaments, tournamentsPage.limit],
  )
  const editionPage = useMemo(
    () => asPagedList(dir.meta?.editions ? { items: asRecordArray(dir.editions), meta: dir.meta.editions } : dir.editions, editionsPage.limit),
    [dir.editions, dir.meta, editionsPage.limit],
  )
  const userPage = useMemo(
    () => asPagedList(dir.meta?.users ? { items: asRecordArray(dir.users), meta: dir.meta.users } : dir.users, usersPage.limit),
    [dir.meta, dir.users, usersPage.limit],
  )
  const tournamentRows = tournamentPage.items
  const editionRows = editionPage.items
  const userRows = userPage.items

  const stats: Array<{ label: string; value: unknown; href?: string }> = [
    {
      label: t("dashboard:ops.statTournaments"),
      value: data.tournaments,
      href: `/${lng}/ops/tournaments`,
    },
    {
      label: t("dashboard:ops.statEditions"),
      value: data.editions,
    },
    {
      label: t("dashboard:ops.statOpenRequests"),
      value: data.openRequests ?? data.pending_requests ?? data.requests,
      href: `/${lng}/ops/requests`,
    },
    {
      label: t("dashboard:ops.statActiveMembers"),
      value: data.activeMembers ?? data.members,
      href: `/${lng}/ops/members`,
    },
    {
      label: t("dashboard:ops.statUsers"),
      value: data.users,
      href: `/${lng}/ops/users`,
    },
    {
      label: t("dashboard:ops.statActiveEntitlements"),
      value: data.activeEntitlements ?? data.premium_servers,
      href: `/${lng}/ops/servers`,
    },
    {
      label: t("dashboard:ops.statBillingActions"),
      value: data.billingActions,
      href: `/${lng}/ops/payments`,
    },
  ]

  return {
    t,
    q,
    setQ,
    tournamentsPage,
    editionsPage,
    usersPage,
    directory,
    tournamentPage,
    editionPage,
    userPage,
    tournamentRows,
    editionRows,
    userRows,
    stats,
  }
}

export type OpsHomePageModel = ReturnType<typeof useOpsHomePage>
