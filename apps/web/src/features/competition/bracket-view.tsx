"use client"

import { isGroupBracket } from "@osutourney/contracts/group-stage"
import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { BracketNodePanel } from "@/features/competition/bracket-node-panel"
import { BracketTree } from "@/components/bracket-tree"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import { labelOf } from "@/components/resource-list"
import type { BracketPageModel } from "@/features/competition/use-bracket-page"

export function BracketView({ model }: { model: BracketPageModel }) {
  const {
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
  } = model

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
