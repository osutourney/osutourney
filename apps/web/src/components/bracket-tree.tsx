"use client"

import { Text } from "@osutourney/ui"
import { useId, useMemo } from "react"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { layoutBracketTree, layoutMatchdays, resolveSlotSources } from '@osutourney/contracts/bracket-layout';

export type BracketTreeNode = {
  id: string
  index?: number
  name?: string
  round_id?: string | null
  next_node_id?: string | null
  loser_next_node_id?: string | null
  state?: Record<string, unknown>
  status?: string
  /** Lobbies linked to this node (shown as a chip on the card). */
  lobbyCount?: number
  /** sync | async — shown as a chip on the card. */
  mode?: string
  /** Optional round label shown in the card header. */
  roundLabel?: string
  /** Effective series length label (e.g. `BO5`) from round/edition cascade. */
  bestOfLabel?: string
}

/**
 * Vertical pitch per leaf slot. Must fit a full card (header + 2 sides +
 * winner/loser routes + lobby footer) plus a small gap — keep in sync with CSS
 * `--bracket-slot` / `min-height: calc(var(--bracket-slot) - 0.75rem)`.
 */
const SLOT_PX = 192
const ROUND_PX = 240
const ROUND_GAP_PX = 40
const LABEL_PX = 40
/** Midpoint of the card body for wire anchors (below the column label). */
const CARD_MID_PX = 90

function sideIds(node: BracketTreeNode) {
  const state = node.state ?? {}
  return {
    home: String(state.home_team_id ?? ""),
    away: String(state.away_team_id ?? ""),
    winner: String(state.winner_team_id ?? ""),
    homeScore: state.home_score,
    awayScore: state.away_score,
  }
}

function nodeTag(node: BracketTreeNode | undefined) {
  if (!node) return "—"
  if (node.index != null && !Number.isNaN(Number(node.index))) return `#${node.index}`
  return node.name?.trim() || node.id.slice(0, 6)
}

export function BracketTree({
  nodes,
  selectedId,
  onSelect,
  teamLabel,
  /** Full bracket (upper+lower) so loser/winner destinations resolve across halves. */
  lookupNodes,
}: {
  nodes: BracketTreeNode[]
  selectedId?: string | null
  onSelect?: (node: BracketTreeNode) => void
  teamLabel?: (teamId: string) => string
  lookupNodes?: BracketTreeNode[]
}) {
  const { t } = useSiteI18n()
  const wiresId = useId()
  const universe = lookupNodes ?? nodes
  const layout = useMemo(
    () => (nodes.some((node) => node.state?.side === "group") ? layoutMatchdays(nodes) : layoutBracketTree(nodes, universe)),
    [nodes, universe],
  )
  const byId = useMemo(() => {
    const map = new Map<string, BracketTreeNode>()
    for (const node of universe) map.set(node.id, node)
    for (const node of nodes) map.set(node.id, node)
    return map
  }, [universe, nodes])

  const labelOf = (id: string) => {
    if (!id) return "TBD"
    return teamLabel?.(id) ?? id.slice(0, 8)
  }

  const sourceLabel = (nodeId: string, kind: "winner" | "loser") => {
    const node = byId.get(nodeId)
    const tag = nodeTag(node)
    return kind === "loser"
      ? t("dashboard:bracket.loserOf", { node: tag })
      : t("dashboard:bracket.winnerOf", { node: tag })
  }

  const positionOf = useMemo(() => {
    const map = new Map<string, { roundIndex: number; slot: number }>()
    layout.rounds.forEach((round, roundIndex) => {
      for (const node of round.nodes) {
        map.set(node.id, { roundIndex, slot: node.slot })
      }
    })
    return map
  }, [layout])

  if (!layout.rounds.length) {
    return <Text muted>{t("dashboard:competitionFlow.noNodes")}</Text>
  }

  const roundCount = layout.rounds.length
  const canvasHeight = Math.max(1, layout.maxSlot + 1) * SLOT_PX + LABEL_PX
  const canvasWidth = roundCount * ROUND_PX + Math.max(0, roundCount - 1) * ROUND_GAP_PX

  const nodeCenterY = (slot: number) => LABEL_PX + slot * SLOT_PX + CARD_MID_PX
  const nodeRightX = (roundIndex: number) => roundIndex * (ROUND_PX + ROUND_GAP_PX) + ROUND_PX - 4
  const nodeLeftX = (roundIndex: number) => roundIndex * (ROUND_PX + ROUND_GAP_PX) + 4

  return (
    <div className="bracket-tree">
      <div
        className="bracket-tree__canvas"
        style={{
          width: canvasWidth,
          minHeight: canvasHeight,
          ["--bracket-slot" as string]: `${SLOT_PX}px`,
          ["--bracket-round-width" as string]: `${ROUND_PX}px`,
        }}
      >
        <svg
          className="bracket-tree__wires"
          width={canvasWidth}
          height={canvasHeight}
          viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
          aria-hidden
        >
          <defs>
            <marker
              id={`${wiresId}-arrow`}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>
          {layout.edges.map((edge) => {
            const from = positionOf.get(edge.from)
            const to = positionOf.get(edge.to)
            if (!from || !to) return null
            const x1 = nodeRightX(from.roundIndex)
            const x2 = nodeLeftX(to.roundIndex)
            const y1 = nodeCenterY(from.slot)
            const y2 = nodeCenterY(to.slot)
            const midX = (x1 + x2) / 2
            return (
              <path
                key={`${edge.from}-${edge.to}`}
                className="bracket-tree__wire"
                d={`M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`}
                fill="none"
                markerEnd={`url(#${wiresId}-arrow)`}
              />
            )
          })}
        </svg>

        {layout.rounds.map((round) => (
          <div
            key={round.key}
            className="bracket-tree__round"
            style={{ height: canvasHeight }}
          >
            {round.label ? (
              <div className="bracket-tree__round-label">{round.label}</div>
            ) : (
              <div className="bracket-tree__round-label bracket-tree__round-label--pad" />
            )}
            {round.nodes.map((node) => {
              const sides = sideIds(node)
              const selected = selectedId === node.id
              const next = node.next_node_id ? byId.get(node.next_node_id) : undefined
              const loserNext = node.loser_next_node_id
                ? byId.get(node.loser_next_node_id)
                : undefined
              const sources = resolveSlotSources(node.id, universe)
              const homeText = sides.home
                ? labelOf(sides.home)
                : sources.home
                  ? sourceLabel(sources.home.nodeId, sources.home.kind)
                  : "TBD"
              const awayText = sides.away
                ? labelOf(sides.away)
                : sources.away
                  ? sourceLabel(sources.away.nodeId, sources.away.kind)
                  : "TBD"
              return (
                <button
                  key={node.id}
                  type="button"
                  className={`bracket-tree__node${selected ? " is-selected" : ""}`}
                  style={{ top: `calc(${LABEL_PX}px + ${node.slot} * var(--bracket-slot))` }}
                  onClick={() => onSelect?.(node)}
                >
                  <div className="bracket-tree__node-header">
                    <span>#{node.index ?? "—"}</span>
                    {node.bestOfLabel && node.bestOfLabel !== "—" ? (
                      <span className="bracket-tree__bo">{node.bestOfLabel}</span>
                    ) : null}
                    {node.status ? (
                      <StatusChip kind="match" status={String(node.status)} />
                    ) : null}
                  </div>
                  <div
                    className={`bracket-tree__side${sides.winner && sides.winner === sides.home ? " is-winner" : ""}${!sides.home ? " is-pending" : ""}`}
                  >
                    <span className="bracket-tree__side-label">
                      {t("dashboard:competitionFlow.home")}
                    </span>
                    <span>{homeText}</span>
                    <span>{sides.homeScore != null ? String(sides.homeScore) : "—"}</span>
                  </div>
                  <div
                    className={`bracket-tree__side${sides.winner && sides.winner === sides.away ? " is-winner" : ""}${!sides.away ? " is-pending" : ""}`}
                  >
                    <span className="bracket-tree__side-label">
                      {t("dashboard:competitionFlow.away")}
                    </span>
                    <span>{awayText}</span>
                    <span>{sides.awayScore != null ? String(sides.awayScore) : "—"}</span>
                  </div>
                  {next || loserNext ? (
                    <div className="bracket-tree__routes">
                      {next ? (
                        <span>
                          {t("dashboard:bracket.winnerTo", { node: nodeTag(next) })}
                        </span>
                      ) : null}
                      {loserNext ? (
                        <span>
                          {t("dashboard:bracket.loserTo", { node: nodeTag(loserNext) })}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  {node.mode != null || node.lobbyCount != null ? (
                    <div className="bracket-tree__node-footer">
                      <span>
                        {node.mode === "async"
                          ? t("dashboard:competitionFlow.modeAsync")
                          : t("dashboard:competitionFlow.modeSync")}
                      </span>
                      <span>
                        {t("dashboard:competitionFlow.lobbyCount", {
                          count: node.lobbyCount ?? 0,
                        })}
                      </span>
                    </div>
                  ) : null}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
