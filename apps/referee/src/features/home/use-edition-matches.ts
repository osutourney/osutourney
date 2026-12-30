import { t as i18nT, type Locale } from "@osutourney/i18n"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import {
  asPagedList,
  DEFAULT_LIST_LIMIT,
  withPageParams,
} from "../../lib/paged-list"
import type {
  AuthUser,
  RefereeRemoteClient,
  RemoteLobby,
  RemoteMatch,
  StaffEdition,
} from "../../lib/remote-api"
import {
  groupMatchesByDate,
  humanizeOption,
  idOf,
  rostersByTeam,
  UNASSIGNED,
} from "./edition-match-helpers"

type EditionMatchesInput = {
  locale: Locale
  remote: RefereeRemoteClient
  user: AuthUser
  edition: StaffEdition
  editionId: string
}

/** Filters, paging and data of the match list of an edition. */
export function useEditionMatches({ locale, remote, user, edition, editionId }: EditionMatchesInput) {
  const qc = useQueryClient()

  const [search, setSearch] = useState("")
  const [divisionFilter, setDivisionFilter] = useState("")
  const [roundFilter, setRoundFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(DEFAULT_LIST_LIMIT)

  const roundsQuery = useQuery({
    queryKey: ["edition-rounds", editionId],
    queryFn: () => remote.listRounds(editionId),
  })
  const divisionsQuery = useQuery({
    queryKey: ["edition-divisions", editionId],
    queryFn: () => remote.listDivisions(editionId),
  })
  const teamsQuery = useQuery({
    queryKey: ["edition-teams", editionId],
    queryFn: () => remote.listTeams(editionId),
  })
  const playersQuery = useQuery({
    queryKey: ["edition-players", editionId],
    queryFn: () => remote.listPlayers(editionId),
  })
  const editionDetailQuery = useQuery({
    queryKey: ["ref-edition", editionId],
    queryFn: () => remote.getEdition(editionId),
    initialData: edition,
  })

  const matchParams = useMemo(
    () =>
      withPageParams(
        {
          q: search.trim() || undefined,
          division:
            divisionFilter === UNASSIGNED
              ? "__none__"
              : divisionFilter || undefined,
          round: roundFilter || undefined,
          status: statusFilter || undefined,
        },
        page,
        limit,
      ),
    [search, divisionFilter, roundFilter, statusFilter, page, limit],
  )

  const matchesQuery = useQuery({
    queryKey: ["edition-matches", editionId, matchParams],
    queryFn: () => remote.listMatches(editionId, matchParams),
  })

  const matchPage = useMemo(
    () => asPagedList<RemoteMatch>(matchesQuery.data, limit),
    [matchesQuery.data, limit],
  )

  const matchIds = matchPage.items.map((row) => String(row.id)).filter(Boolean).join(",")
  const lobbiesQuery = useQuery({
    queryKey: ["edition-lobbies", editionId, matchIds],
    enabled: matchesQuery.isSuccess && matchIds.length > 0,
    queryFn: () => remote.listLobbies(editionId, { match_ids: matchIds }),
  })

  const claimMutation = useMutation({
    mutationFn: ({ lobbyId, leave }: { lobbyId: string; leave: boolean }) =>
      leave
        ? remote.leaveLobbyRole(lobbyId, "referee", user.id)
        : remote.joinLobbyRole(lobbyId, "referee", user.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["edition-lobbies", editionId] })
    },
  })

  const teamsById = useMemo(
    () => new Map((teamsQuery.data ?? []).map((tm) => [String(tm.id), tm])),
    [teamsQuery.data],
  )
  const playersByTeam = useMemo(() => rostersByTeam(playersQuery.data ?? []), [playersQuery.data])
  const roundsById = useMemo(
    () => new Map((roundsQuery.data ?? []).map((r) => [String(r.id), r])),
    [roundsQuery.data],
  )

  const editionSettings = editionDetailQuery.data?.settings ?? edition.settings
  const divisions = useMemo(() => divisionsQuery.data ?? [], [divisionsQuery.data])
  const showDivision = divisions.length > 1

  const lobbyRows = useMemo(
    () => asPagedList<RemoteLobby>(lobbiesQuery.data).items,
    [lobbiesQuery.data],
  )
  const lobbyById = useMemo(
    () => new Map(lobbyRows.map((l) => [String(l.id), l])),
    [lobbyRows],
  )

  const pageMatches = useMemo(
    () =>
      [...matchPage.items].sort((a, b) =>
        String(idOf(a, "scheduledAt", "scheduled_at") ?? "").localeCompare(
          String(idOf(b, "scheduledAt", "scheduled_at") ?? ""),
        ),
      ),
    [matchPage.items],
  )

  const groups = useMemo(() => groupMatchesByDate(pageMatches), [pageMatches])

  const divisionOptions = useMemo(
    () => [
      { value: UNASSIGNED, label: i18nT(locale, "dashboard:rows.unassigned") },
      ...divisions.map((d) => ({ value: String(d.id), label: d.name })),
    ],
    [divisions, locale],
  )
  const roundOptions = useMemo(
    () => (roundsQuery.data ?? []).map((r) => ({ value: String(r.id), label: r.name })),
    [roundsQuery.data],
  )
  const statusOptions = useMemo(() => {
    const facets = matchPage.meta.facets
    const fromFacets = Array.isArray(facets?.statuses)
      ? (facets.statuses as unknown[]).map(String).filter(Boolean)
      : []
    const set = new Set<string>(fromFacets)
    for (const m of matchPage.items) {
      if (m.status) set.add(String(m.status))
    }
    if (statusFilter) set.add(statusFilter)
    return [...set].sort().map((value) => ({ value, label: humanizeOption(value) }))
  }, [matchPage.meta.facets, matchPage.items, statusFilter])

  useEffect(() => {
    setPage(1)
  }, [search, divisionFilter, roundFilter, statusFilter, limit])

  useEffect(() => {
    if (page > matchPage.meta.pages) setPage(matchPage.meta.pages)
  }, [page, matchPage.meta.pages])

  const activeCount =
    (showDivision && divisionFilter ? 1 : 0) +
    (roundFilter ? 1 : 0) +
    (statusFilter ? 1 : 0)
  const clearFilters = () => {
    setSearch("")
    setDivisionFilter("")
    setRoundFilter("")
    setStatusFilter("")
  }

  return {
    filters: {
      search,
      setSearch,
      divisionFilter,
      setDivisionFilter,
      roundFilter,
      setRoundFilter,
      statusFilter,
      setStatusFilter,
      showDivision,
      divisionOptions,
      roundOptions,
      statusOptions,
      activeCount,
      clearFilters,
    },
    setPage,
    setLimit,
    matchesQuery,
    matchPage,
    groups,
    claimMutation,
    teamsById,
    playersByTeam,
    roundsById,
    editionSettings,
    lobbyById,
  }
}
