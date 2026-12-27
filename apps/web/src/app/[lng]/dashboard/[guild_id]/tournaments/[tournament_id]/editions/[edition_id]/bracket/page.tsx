"use client"

import { formatBestOfForRound, isGroupBracket } from "@osutourney/contracts"
import { Button, EmptyState, LoadingState, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { BracketNodePanel } from "@/components/bracket-node-panel"
import { BracketTree, type BracketTreeNode } from "@/components/bracket-tree"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { EntitySelect, type EntitySelectOption } from "@/components/entity-select"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import {
  generateEditionBracket,
  listBracketNodes,
  listBrackets,
  listLobbies,
  listRounds,
  syncEditionCompetition,
} from "@/features/competition/api"
import { lobbiesForNode } from "@/features/competition/node-utils"
import { getEdition, listTeams } from "@/features/dashboard/api"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { matchesAnyPrefix, useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { splitBracketNodes } from "@/lib/bracket-split"
import { toEntityId, toEntityIdOrUndefined } from "@/lib/public-id"
import { isBracketRound } from "@/lib/round-kind"

type Row = Record<string, unknown>

export default function BracketPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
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

  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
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
  const teams = useQuery({
    queryKey: ["teams", edition_id],
    queryFn: () => listTeams({ edition_id }),
  })

  const divisionRows = (divisions.data ?? []) as Row[]
  // Finished divisions can still be opened; one still being played opens first.
  const showDivision = divisionRows.length > 1
  const openDivisions = divisionRows.filter((row) => String(row.status ?? "") !== "completed")
  const defaultDivision =
    openDivisions.find((row) => row.isDefault || row.is_default) ??
    openDivisions[0] ??
    divisionRows.find((row) => row.isDefault || row.is_default) ??
    divisionRows[0] ??
    null
  const activeDivision = showDivision
    ? (divisionRows.find((row) => String(row.id) === divisionId) ?? defaultDivision)
    : defaultDivision
  const activeDivisionId = activeDivision ? String(activeDivision.id) : ""

  const roundRows = useMemo(() => {
    const all = (rounds.data ?? []) as Row[]
    if (!activeDivisionId) return all
    return all.filter((row) => {
      const owner = row.division_id ?? row.divisionId
      return owner == null || String(owner) === activeDivisionId
    })
  }, [rounds.data, activeDivisionId])
  const bracketRounds = useMemo(() => roundRows.filter(isBracketRound), [roundRows])

  const brackets = useQuery({
    queryKey: ["brackets", activeDivisionId],
    queryFn: () => listBrackets(toEntityIdOrUndefined(activeDivisionId)!),
    enabled: Boolean(toEntityIdOrUndefined(activeDivisionId)),
  })
  const bracketRows = (brackets.data ?? []) as Row[]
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
    () => ((teams.data ?? []) as Row[]).map((row) => ({ value: String(row.id), label: labelOf(row) })),
    [teams.data],
  )
  const teamLabel = useMemo(() => {
    const names = new Map(teamOptions.map((option) => [option.value, option.label]))
    return (id: string) => names.get(id) ?? id.slice(0, 8)
  }, [teamOptions])

  const treeNodes = useMemo<BracketTreeNode[]>(
    () =>
      ((nodes.data ?? []) as Row[]).map((row) => {
        const id = String(row.id)
        const state = (row.state as Row | undefined) ?? {}
        const nodeRoundId = row.round_id ? String(row.round_id) : null
        const round = nodeRoundId ? roundRows.find((r) => String(r.id) === nodeRoundId) : undefined
        return {
          id,
          index: typeof row.index === "number" ? row.index : Number(row.index ?? 0),
          name: row.name ? String(row.name) : undefined,
          round_id: nodeRoundId,
          next_node_id: row.next_node_id ? String(row.next_node_id) : null,
          loser_next_node_id: row.loser_next_node_id ? String(row.loser_next_node_id) : null,
          state,
          status: row.status ? String(row.status) : undefined,
          mode: state.mode === "async" ? "async" : "sync",
          lobbyCount: lobbiesForNode(lobbies.data, id).length,
          roundLabel: round ? String(round.name ?? "") : undefined,
          bestOfLabel: formatBestOfForRound(
            round?.settings,
            edition.data?.settings,
          ),
        }
      }),
    [nodes.data, lobbies.data, roundRows, edition.data?.settings],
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

  return (
    <EditionPageChrome
      title={t("dashboard:bracket.title")}
      description={t("dashboard:bracket.description")}
      actions={
        <Toolbar>
          {showDivision ? (
            <EntitySelect
              size="sm"
              value={activeDivisionId || null}
              placeholder={t("dashboard:divisions.chooseDivision")}
              options={divisionRows.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
              onValueChange={(next) => setDivisionId(next ?? "")}
            />
          ) : null}
          {bracketRows.length > 1 ? (
            <EntitySelect
              size="sm"
              value={activeBracketId}
              onValueChange={(next) => next && setBracketId(next)}
              placeholder={t("dashboard:competitionFlow.selectBracket")}
              options={bracketRows.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
            />
          ) : null}
          {activeDivision && activeBracket && !isGroupBracket(activeBracket) ? (
            <Button variant="outline" loading={regenerate.isPending} onClick={() => regenerate.mutate()}>
              {t("dashboard:competitionFlow.regenerateBracket")}
            </Button>
          ) : null}
        </Toolbar>
      }
    >
      <Stack spacing="loose">
        {isLoading ? <LoadingState /> : null}
        {!isLoading && !activeDivision ? <EmptyState title={t("dashboard:divisions.emptyPool")} /> : null}
        {!isLoading && activeDivision && bracketRounds.length === 0 && bracketRows.length === 0 ? (
          <EmptyState
            title={t("dashboard:competitionFlow.noBracketRound")}
            description={t("dashboard:bracket.noRoundHint")}
          />
        ) : null}
        {activeDivision && bracketRounds.length > 0 && bracketRows.length === 0 ? (
          <EmptyState
            title={t("dashboard:competition.emptyBrackets")}
            description={t("dashboard:bracket.emptyHint")}
          />
        ) : null}

        {activeBracketId && !nodes.isLoading && treeNodes.length === 0 ? (
          <Text muted>{t("dashboard:competition.noNodesYet")}</Text>
        ) : null}

        {upper.length > 0 ? (
          <Stack spacing="tight">
            {lower.length > 0 ? <Text style={{ fontWeight: 600 }}>{t("dashboard:bracket.upper")}</Text> : null}
            <BracketTree
              nodes={upper}
              lookupNodes={treeNodes}
              selectedId={selectedNodeId}
              teamLabel={teamLabel}
              onSelect={(n) => openNode(n.id)}
            />
          </Stack>
        ) : null}
        {lower.length > 0 ? (
          <Stack spacing="tight">
            <Text style={{ fontWeight: 600 }}>{t("dashboard:bracket.lower")}</Text>
            <BracketTree
              nodes={lower}
              lookupNodes={treeNodes}
              selectedId={selectedNodeId}
              teamLabel={teamLabel}
              onSelect={(n) => openNode(n.id)}
            />
          </Stack>
        ) : null}
      </Stack>

      <BracketNodePanel
        node={selectedNode}
        open={nodeOpen}
        onOpenChange={setNodeOpen}
        onChanged={() => {
          void qc.invalidateQueries({ queryKey: ["bracket-nodes", activeBracketId] })
          void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
        }}
        editionId={edition_id}
        base={lobbyBase}
        round={selectedRound}
        teamOptions={teamOptions}
        teamLabel={teamLabel}
        lobbies={selectedNodeLobbies}
        onLobbiesChanged={() => {
          void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
          void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
        }}
      />
    </EditionPageChrome>
  )
}
