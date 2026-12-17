"use client"

import { formatBestOfForRound } from "@osutourney/contracts"
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo, useState } from "react"
import { BracketTree, type BracketTreeNode } from "@/components/bracket-tree"
import { labelOf } from "@/components/resource-list"
import {
  getSiteBracketsBundle,
  getSiteEdition,
} from "@/features/site/api"
import { asRows, idOf, indexById, teamName } from "@/features/site/portal-data"
import { isGroupBracket, PortalGroupsBoard } from "@/features/site/portal-groups-board"
import { StatusChip } from "@/components/status-chip"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function PublicBracketsClient({
  lng,
  tournamentId,
  editionId,
  initialEdition,
  initialRounds,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
  initialRounds?: unknown[] | null
}) {
  const { t } = useSiteI18n(lng)
  const [selectedBracketId, setSelectedBracketId] = useState("")
  const [selectedNodeId, setSelectedNodeId] = useState("")
  useEditionRealtime(
    editionId,
    ["site-brackets-bundle", "site-brackets", "site-bracket-nodes", "site-rounds", "site-matches"],
    ["bracket", "match", "lobby", "round"],
  )

  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })

  const bundle = useQuery({
    queryKey: ["site-brackets-bundle", editionId],
    queryFn: () => getSiteBracketsBundle(editionId),
    // Prefer a full bundle over SSR rounds-only seed (avoids empty brackets flash).
    placeholderData: initialRounds
      ? {
          edition_id: Number(editionId) || 0,
          rounds: initialRounds,
          teams: [],
          matches: [],
          brackets: [],
          nodesByBracketId: {},
        }
      : undefined,
  })

  const teamIndex = useMemo(() => indexById(asRows(bundle.data?.teams)), [bundle.data?.teams])
  const matchByNodeId = useMemo(() => {
    const map = new Map<string, string>()
    for (const match of asRows(bundle.data?.matches)) {
      const nodeId = idOf(match.bracket_node_id)
      if (nodeId && match.id != null) map.set(nodeId, idOf(match.id))
    }
    return map
  }, [bundle.data?.matches])

  const divisionIds = useMemo(() => {
    const ids = new Set<string>()
    for (const row of asRows(bundle.data?.rounds)) {
      const divisionId = row.division_id ?? row.divisionId
      if (divisionId) ids.add(String(divisionId))
    }
    return [...ids]
  }, [bundle.data?.rounds])

  const brackets = (bundle.data?.brackets ?? []) as Record<string, unknown>[]

  const activeBracketId =
    selectedBracketId ||
    (brackets[0] ? String(brackets[0].id) : "")

  const nodes = useMemo(
    () => (activeBracketId ? (bundle.data?.nodesByBracketId?.[activeBracketId] ?? []) : []),
    [activeBracketId, bundle.data?.nodesByBracketId],
  )

  const roundsById = useMemo(() => {
    const map = new Map<string, Record<string, unknown>>()
    for (const row of asRows(bundle.data?.rounds)) {
      if (row.id != null) map.set(String(row.id), row)
    }
    return map
  }, [bundle.data?.rounds])

  const treeNodes = useMemo(
    () =>
      (nodes as Record<string, unknown>[]).map((row): BracketTreeNode => {
        const roundId = row.round_id ? String(row.round_id) : null
        const round = roundId ? roundsById.get(roundId) : undefined
        return {
          id: String(row.id),
          index: typeof row.index === "number" ? row.index : Number(row.index ?? 0),
          name: row.name ? String(row.name) : undefined,
          round_id: roundId,
          next_node_id: row.next_node_id ? String(row.next_node_id) : null,
          loser_next_node_id: row.loser_next_node_id
            ? String(row.loser_next_node_id)
            : null,
          state: (row.state as Record<string, unknown> | undefined) ?? {},
          status: row.status ? String(row.status) : undefined,
          roundLabel: round ? String(round.name ?? "") : undefined,
          bestOfLabel: formatBestOfForRound(
            round?.settings,
            edition.data?.settings,
          ),
        }
      }),
    [nodes, roundsById, edition.data?.settings],
  )

  const activeBracket = brackets.find((b) => String(b.id) === activeBracketId)
  const teamLabel = (teamId: string) => teamName(teamIndex.get(teamId), teamId)
  const selectedNode = treeNodes.find((node) => node.id === selectedNodeId)
  const selectedMatchId = selectedNode ? matchByNodeId.get(selectedNode.id) : undefined

  if ((edition.isLoading && !edition.data) || (bundle.isLoading && !bundle.data)) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }
  if (edition.isError && !edition.data) {
    return <EmptyState title={t("edition.notFound")} />
  }

  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("edition.brackets")}
        description={String(edition.data?.name ?? "")}
        actions={
          <Toolbar>
            <Button size="sm" variant="outline" render={<Link href={base} />}>
              {t("edition.portal")}
            </Button>
            <Button size="sm" variant="ghost" render={<Link href={`${base}/stats`} />}>
              {t("edition.stats")}
            </Button>
          </Toolbar>
        }
      />

      {!divisionIds.length ? (
        <EmptyState
          title={t("edition.noDivisions")}
          description={t("edition.noDivisionsHint")}
        />
      ) : null}

      {brackets.length > 0 ? (
        <Toolbar>
          {brackets.map((b) => (
            <Button
              key={String(b.id)}
              size="sm"
              variant={String(b.id) === activeBracketId ? "default" : "outline"}
              onClick={() => setSelectedBracketId(String(b.id))}
            >
              {labelOf(b)}
            </Button>
          ))}
        </Toolbar>
      ) : divisionIds.length > 0 && !bundle.isLoading ? (
        <EmptyState title={t("edition.noBrackets")} />
      ) : null}

      {activeBracket && isGroupBracket(activeBracket) ? (
        <PortalGroupsBoard
          lng={lng}
          bracket={activeBracket}
          nodes={nodes as Record<string, unknown>[]}
          teams={asRows(bundle.data?.teams)}
        />
      ) : activeBracketId && !bundle.isLoading ? (
        <Text muted>
          {t("edition.groupsBoardHint")}{" "}
          <Link href={`${base}/groups`}>{t("edition.groups")}</Link>
        </Text>
      ) : null}

      {activeBracketId ? (
        <Panel variant="glass">
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("edition.bracketTree")}</Text>
          </Panel.Header>
          <Panel.Body>
            {bundle.isLoading ? <LoadingState /> : null}
            {!bundle.isLoading && treeNodes.length === 0 ? (
              <Text muted>{t("edition.noNodes")}</Text>
            ) : (
              <BracketTree
                nodes={treeNodes}
                teamLabel={teamLabel}
                selectedId={selectedNodeId || null}
                onSelect={(node) =>
                  setSelectedNodeId((current) => (current === node.id ? "" : node.id))
                }
              />
            )}
          </Panel.Body>
          {selectedNode ? (
            <Panel.Footer>
              <div className="portal-bracket-selection">
                <span>
                  #{selectedNode.index ?? "—"} ·{" "}
                  {teamLabel(String(selectedNode.state?.home_team_id ?? "")) || "TBD"}
                  {" vs "}
                  {teamLabel(String(selectedNode.state?.away_team_id ?? "")) || "TBD"}{" "}
                  {selectedNode.status ? (
                    <StatusChip kind="match" status={selectedNode.status} />
                  ) : null}
                </span>
                {selectedMatchId ? (
                  <Button
                    size="sm"
                    variant="outline"
                    render={<Link href={`${base}/matches/${selectedMatchId}`} />}
                  >
                    {t("edition.openMatch")}
                  </Button>
                ) : (
                  <Text muted>{t("edition.nodeNoMatch")}</Text>
                )}
              </div>
            </Panel.Footer>
          ) : null}
        </Panel>
      ) : null}
    </Stack>
  )
}
