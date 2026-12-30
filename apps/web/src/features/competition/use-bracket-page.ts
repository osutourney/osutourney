"use client"

import { rowsOf } from "@/lib/paged-list"
import { isGroupBracket } from "@osutourney/rules/group-stage"
import { formatBestOfForRound } from "@osutourney/rules/referee-rules-facts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { type BracketTreeNode } from "@/components/bracket-tree"
import { type EntitySelectOption } from "@/components/entity-select"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import {
  generateEditionBracket,
  listBracketNodes,
  listBrackets,
  listLobbies,
  listRounds,
  syncEditionCompetition,
  listMatches,
} from "@/features/competition/api"
import { lobbiesForNode } from "@/features/competition/node-utils"
import { getEdition, listTeams } from "@/lib/dashboard-api"
import { listEditionDivisions } from "@/lib/divisions-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { matchesAnyPrefix, useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { splitBracketNodes } from "@/lib/bracket-split"
import { toEntityId, toEntityIdOrUndefined } from "@/lib/public-id"
import { isBracketRound } from "@/lib/round-kind"
import { type Row } from "@/features/competition/bracket-model"

export function useBracketPage() {
  const { t } = useSiteI18n()
  const { lng, tournament_id, edition_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
  }>()
  const searchParams = useSearchParams()
  const editionIdNum = toEntityId(edition_id)
  const notify = useNotify()
  const qc = useQueryClient()
  const [divisionId, setDivisionId] = useState("")
  const [bracketId, setBracketId] = useState(searchParams.get("bracket") ?? "")
  const [selectedNodeId, setSelectedNodeId] = useState("")
  const [nodeOpen, setNodeOpen] = useState(false)
  const [deepLinkDone, setDeepLinkDone] = useState(false)

  const editionBase = `/${lng}/dashboard/${tournament_id}/${edition_id}`
  const lobbyBase = `${editionBase}/matches`

  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const rounds = useQuery({
    queryKey: ["rounds", edition_id],
    queryFn: () => listRounds(editionIdNum),
  })
  const lobbies = useQuery({
    queryKey: ["lobbies", edition_id],
    queryFn: () => listLobbies(editionIdNum),
  })
  const matches = useQuery({
    queryKey: ["matches", edition_id, "bracket"],
    queryFn: () => listMatches(editionIdNum),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id],
    queryFn: () => listTeams({ edition_id }),
  })

  const divisionRows = divisions.data ?? []
  // Finished divisions can still be opened; one still being played opens first.
  const showDivision = divisionRows.length > 1
  const openDivisions = divisionRows.filter((row) => String(row.status ?? "") !== "completed")
  const defaultDivision =
    openDivisions.find((row) => row.isDefault) ??
    openDivisions[0] ??
    divisionRows.find((row) => row.isDefault) ??
    divisionRows[0] ??
    null
  const activeDivision = showDivision
    ? (divisionRows.find((row) => String(row.id) === divisionId) ?? defaultDivision)
    : defaultDivision
  const activeDivisionId = activeDivision ? String(activeDivision.id) : ""

  const roundRows = useMemo(() => {
    const all = rowsOf(rounds.data)
    if (!activeDivisionId) return all
    return all.filter((row) => {
      const owner = row.division_id
      return owner == null || String(owner) === activeDivisionId
    })
  }, [rounds.data, activeDivisionId])
  const bracketRounds = useMemo(() => roundRows.filter(isBracketRound), [roundRows])

  const brackets = useQuery({
    queryKey: ["brackets", activeDivisionId],
    queryFn: () => listBrackets(toEntityIdOrUndefined(activeDivisionId)!),
    enabled: Boolean(toEntityIdOrUndefined(activeDivisionId)),
  })
  const bracketRows = rowsOf(brackets.data)
  // Groups have their own page: open the elimination tree first when both exist.
  const activeBracket =
    bracketRows.find((row) => String(row.id) === bracketId)
    ?? bracketRows.find((row) => !isGroupBracket(row))
    ?? bracketRows[0]
    ?? null
  const activeBracketId = activeBracket ? String(activeBracket.id) : ""
  const nodes = useQuery({
    queryKey: ["bracket-nodes", activeBracketId],
    queryFn: () => listBracketNodes(activeBracketId),
    enabled: Boolean(activeBracketId),
  })

  const teamOptions = useMemo<EntitySelectOption[]>(
    () => rowsOf(teams.data).map((row) => ({ value: String(row.id), label: labelOf(row) })),
    [teams.data],
  )
  const teamLabel = useMemo(() => {
    const names = new Map(teamOptions.map((option) => [option.value, option.label]))
    return (id: string) => names.get(id) ?? id.slice(0, 8)
  }, [teamOptions])
  const teamImages = useMemo(
    () => new Map(rowsOf(teams.data).map((row) => [String(row.id), String(row.logoUrl ?? "")])),
    [teams.data],
  )

  const treeNodes = useMemo<BracketTreeNode[]>(
    () =>
      (rowsOf(nodes.data)).map((row) => {
        const id = String(row.id)
        const state = (row.state as Row | undefined) ?? {}
        const nodeRoundId = row.round_id ? String(row.round_id) : null
        const round = nodeRoundId ? roundRows.find((r) => String(r.id) === nodeRoundId) : undefined
        // The match holds the score and the time of the node.
        const match = rowsOf(matches.data).find((m) => String((m as Row).bracket_node_id) === id) as Row | undefined
        const result = (match?.result as Row | undefined) ?? {}
        return {
          id,
          index: typeof row.index === "number" ? row.index : Number(row.index ?? 0),
          round_id: nodeRoundId,
          next_node_id: row.next_node_id ? String(row.next_node_id) : null,
          loser_next_node_id: row.loser_next_node_id ? String(row.loser_next_node_id) : null,
          state: {
            ...state,
            home_score: result.home_score ?? state.home_score,
            away_score: result.away_score ?? state.away_score,
          },
          mode: state.mode === "async" ? "async" : "sync",
          lobbyCount: lobbiesForNode(lobbies.data, id).length,
          status: match?.status ? String(match.status) : undefined,
          scheduledAt: [match, ...lobbiesForNode(lobbies.data, id) as Row[]]
            .map((row) => String((row as Row | undefined)?.scheduledAt ?? ""))
            .filter(Boolean)[0],
          homeImage: teamImages.get(String(state.home_team_id ?? "")),
          awayImage: teamImages.get(String(state.away_team_id ?? "")),
          roundLabel: round ? String(round.name ?? "") : undefined,
          bestOfLabel: formatBestOfForRound(
            round?.settings,
            edition.data?.settings,
          ),
        }
      }),
    [nodes.data, lobbies.data, roundRows, edition.data?.settings, teamImages, matches.data],
  )
  const { upper, lower } = useMemo(() => splitBracketNodes(treeNodes), [treeNodes])

  // Read the open node from fresh query data, not from a stale click snapshot.
  const selectedNode = treeNodes.find((n) => n.id === selectedNodeId) ?? null
  const selectedRound = selectedNode?.round_id
    ? (roundRows.find((r) => String(r.id) === selectedNode.round_id) ?? null)
    : null
  const selectedNodeLobbies = useMemo(
    () => (selectedNode ? lobbiesForNode(lobbies.data, selectedNode.id) : []),
    [selectedNode, lobbies.data],
  )

  // Deep link from the lobby detail: ?bracket=<id>&node=<id>
  const wantedNodeId = searchParams.get("node")
  useEffect(() => {
    if (deepLinkDone || !wantedNodeId) return
    if (!treeNodes.some((n) => n.id === wantedNodeId)) return
    setSelectedNodeId(wantedNodeId)
    setNodeOpen(true)
    setDeepLinkDone(true)
  }, [deepLinkDone, wantedNodeId, treeNodes])

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
    void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
    void qc.invalidateQueries({ queryKey: ["rounds", edition_id] })
    void qc.invalidateQueries({ queryKey: ["brackets", activeDivisionId] })
    void qc.invalidateQueries({ queryKey: ["bracket-nodes", activeBracketId] })
  }

  const room = useMemo(() => ({ edition_id: editionIdNum }), [editionIdNum])
  useRealtimeRoom(room, (event) => {
    if (!matchesAnyPrefix(event, ["lobby", "bracket", "match", "round", "competition"])) return
    invalidate()
  })

  // Rounds and brackets follow their dates and the registered teams on their own; this only asks the server to
  // catch up (idempotent), e.g. right after dates were edited elsewhere.
  useEffect(() => {
    let cancelled = false
    void syncEditionCompetition(edition_id)
      .then(() => {
        if (!cancelled) invalidate()
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edition_id])

  const regenerate = useMutation({
    mutationFn: () => generateEditionBracket(edition_id, { division_id: activeDivisionId, force: true }),
    onSuccess: () => {
      notify.success(t("dashboard:competitionFlow.bracketGenerated"))
      invalidate()
    },
    onError: (e) => notify.error(e),
  })
  function openNode(id: string) {
    setSelectedNodeId(id)
    setNodeOpen(true)
  }

  const isLoading = divisions.isLoading || rounds.isLoading

  return {
    t,
    edition_id,
    qc,
    setDivisionId,
    setBracketId,
    selectedNodeId,
    nodeOpen,
    setNodeOpen,
    lobbyBase,
    divisionRows,
    showDivision,
    activeDivision,
    activeDivisionId,
    bracketRounds,
    bracketRows,
    activeBracket,
    activeBracketId,
    nodes,
    teamOptions,
    teamLabel,
    treeNodes,
    upper,
    lower,
    selectedNode,
    selectedRound,
    selectedNodeLobbies,
    regenerate,
    openNode,
    isLoading,
  }
}

export type BracketPageModel = ReturnType<typeof useBracketPage>
