"use client"

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useEffect, useState } from "react"
import { BracketNodeLobbies } from "@/features/competition/bracket-node-lobbies"
import { BracketNodeRundown } from "@/features/competition/bracket-node-rundown"
import { BracketNodeSeriesRundown } from "@/features/competition/bracket-node-series-rundown"
import type { BracketTreeNode } from "@/components/bracket-tree"
import { EntitySelect, type EntitySelectOption } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { StatusChip } from "@/components/status-chip"
import {
  ensureBracketNodeLobbies,
  forfeitBracketNode,
  patchBracketNodeState,
} from "@/features/competition/api"
import { nodeMode, type NodeMode } from "@/features/competition/node-utils"
import { useEditionTimezone } from "@/features/dashboard/use-edition-timezone"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

const NONE = "__none"

export type BracketNodePanelTab = "setup" | "rundown" | "lobbies"

/**
 * Bracket node dialog: Lobbies (create/claim first) · Setup (teams / mode) · Rundown.
 * Bracket advance happens when the lobby is closed/finished (or via WBD), not as a
 * free-standing "pick a winner" control.
 */
export function BracketNodePanel({
  node,
  open,
  onOpenChange,
  onChanged,
  editionId,
  base,
  round,
  teamOptions,
  teamLabel,
  lobbies,
  onLobbiesChanged,
}: {
  node: BracketTreeNode | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Bracket nodes changed (teams / mode / advance). */
  onChanged: () => void
  editionId: string
  /** `/…/competition` base path (lobby detail links). */
  base: string
  round: Record<string, unknown> | null
  teamOptions: EntitySelectOption[]
  teamLabel: (id: string) => string
  /** Lobbies already filtered to this node. */
  lobbies: Record<string, unknown>[]
  onLobbiesChanged: () => void
}) {
  const { t } = useSiteI18n()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>
            {t("dashboard:competitionFlow.node.title", { index: node?.index ?? "—" })}
            {node?.name ? ` · ${node.name}` : ""}
          </DialogTitle>
          <DialogDescription>
            {round ? String(round.name ?? "") : t("dashboard:competitionFlow.node.noRound")}
          </DialogDescription>
        </DialogHeader>
        {node ? (
          <NodePanelBody
            key={node.id}
            node={node}
            onClose={() => onOpenChange(false)}
            onChanged={onChanged}
            editionId={editionId}
            base={base}
            round={round}
            teamOptions={teamOptions}
            teamLabel={teamLabel}
            lobbies={lobbies}
            onLobbiesChanged={onLobbiesChanged}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function NodePanelBody({
  node,
  onClose,
  onChanged,
  editionId,
  base,
  round,
  teamOptions,
  teamLabel,
  lobbies,
  onLobbiesChanged,
}: {
  node: BracketTreeNode
  onClose: () => void
  onChanged: () => void
  editionId: string
  base: string
  round: Record<string, unknown> | null
  teamOptions: EntitySelectOption[]
  teamLabel: (id: string) => string
  lobbies: Record<string, unknown>[]
  onLobbiesChanged: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const timezone = useEditionTimezone(editionId)
  const state = node.state ?? {}
  const savedHome = String(state.home_team_id ?? "")
  const savedAway = String(state.away_team_id ?? "")
  const winnerId = String(state.winner_team_id ?? "")
  const savedMode = nodeMode(state)

  // Lobbies first: staff create/claim before rundown is usable.
  const [tab, setTab] = useState<BracketNodePanelTab>(() =>
    lobbies.length > 0 ? "rundown" : "lobbies",
  )
  const [homeId, setHomeId] = useState(savedHome)
  const [awayId, setAwayId] = useState(savedAway)
  const [mode, setMode] = useState<NodeMode>(savedMode)
  const [rundownLobbyId, setRundownLobbyId] = useState("")
  const [busy, setBusy] = useState(false)

  // Keep local edits in sync after the node refetches (e.g. realtime / advance).
  useEffect(() => {
    setHomeId(savedHome)
    setAwayId(savedAway)
    setMode(savedMode)
  }, [savedHome, savedAway, savedMode])

  const activeRundownLobby =
    lobbies.find((l) => String(l.id) === rundownLobbyId) ?? lobbies[0] ?? null
  const rundownId = activeRundownLobby ? String(activeRundownLobby.id) : ""

  const selectOptions: EntitySelectOption[] = [
    { value: NONE, label: t("dashboard:competitionFlow.node.tbd") },
    ...teamOptions,
  ]
  const dirty = homeId !== savedHome || awayId !== savedAway
  const finished = node.status === "finished" || node.status === "completed"
  const hasTeams = Boolean(savedHome && savedAway)

  async function patchState(patch: Record<string, unknown>, success: string) {
    setBusy(true)
    try {
      await patchBracketNodeState(node.id, { ...state, ...patch })
      notify.success(success)
      onChanged()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy(false)
    }
  }

  async function saveTeams() {
    await patchState(
      { home_team_id: homeId || null, away_team_id: awayId || null },
      t("dashboard:competitionFlow.node.teamsSaved"),
    )
  }

  async function changeMode(next: NodeMode) {
    const previous = mode
    setMode(next)
    try {
      setBusy(true)
      await patchBracketNodeState(node.id, { ...state, mode: next })
      // Lobbies follow the mode automatically: sync → 1, async → home + away.
      await ensureBracketNodeLobbies(node.id, { mode: next })
      notify.success(t("dashboard:competitionFlow.node.modeSaved"))
      onChanged()
      onLobbiesChanged()
    } catch (e) {
      setMode(previous)
      notify.error(e)
    } finally {
      setBusy(false)
    }
  }

  /** `winner` is the side that wins by default; the other side forfeits. */
  async function wbd(winner: "home" | "away") {
    const loserSide = winner === "home" ? "away" : "home"
    const winnerName = teamLabel(winner === "home" ? savedHome : savedAway)
    const loserName = teamLabel(winner === "home" ? savedAway : savedHome)
    const ok = await feedback.confirm({
      title: t("dashboard:competitionFlow.node.wbdConfirmTitle", { team: winnerName }),
      description: t("dashboard:competitionFlow.node.wbdConfirm", {
        winner: winnerName,
        loser: loserName,
      }),
      confirmLabel: t("dashboard:competitionFlow.node.wbd", { team: winnerName }),
      destructive: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      await forfeitBracketNode(node.id, loserSide)
      notify.success(t("dashboard:competitionFlow.node.wbdDone", { team: winnerName }))
      onChanged()
      onClose()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy(false)
    }
  }

  const homeName = savedHome ? teamLabel(savedHome) : t("dashboard:competitionFlow.home")
  const awayName = savedAway ? teamLabel(savedAway) : t("dashboard:competitionFlow.away")

  return (
    <Tabs value={tab} onValueChange={(next) => setTab(next as BracketNodePanelTab)}>
      <div className="node-panel__summary">
        {node.status ? <StatusChip kind="match" status={node.status} /> : null}
        <Badge variant="outline">
          {mode === "async"
            ? t("dashboard:competitionFlow.modeAsync")
            : t("dashboard:competitionFlow.modeSync")}
        </Badge>
        <Badge variant="outline">
          {t("dashboard:competitionFlow.lobbyCount", { count: lobbies.length })}
        </Badge>
        {winnerId ? (
          <Badge variant="secondary">
            {t("dashboard:competitionFlow.node.winner", { team: teamLabel(winnerId) })}
          </Badge>
        ) : null}
      </div>

      <TabsList full>
        <TabsTrigger value="lobbies">
          {t("dashboard:competitionFlow.node.tabLobbies")} ({lobbies.length})
        </TabsTrigger>
        <TabsTrigger value="setup">{t("dashboard:competitionFlow.node.tabSetup")}</TabsTrigger>
        <TabsTrigger value="rundown">{t("dashboard:competitionFlow.node.tabRundown")}</TabsTrigger>
      </TabsList>

      <TabsContent value="lobbies">
        <BracketNodeLobbies
          nodeId={node.id}
          editionId={editionId}
          mode={mode}
          lobbies={lobbies}
          base={base}
          onChanged={() => {
            onLobbiesChanged()
            onChanged()
          }}
          onOpenRundown={(lobbyId) => {
            setRundownLobbyId(lobbyId)
            setTab("rundown")
          }}
        />
      </TabsContent>

      <TabsContent value="setup">
        <Stack spacing="loose">
          <div className="node-panel__section">
            <FormField
              label={t("dashboard:competitionFlow.node.modeTitle")}
              description={t("dashboard:competitionFlow.node.modeHint")}
              optionsHelp={[
                {
                  label: t("dashboard:competitionFlow.modeSync"),
                  description: t("dashboard:competitionFlow.modeHelp.sync"),
                },
                {
                  label: t("dashboard:competitionFlow.modeAsync"),
                  description: t("dashboard:competitionFlow.modeHelp.async"),
                },
              ]}
            >
              <EntitySelect
                size="sm"
                value={mode}
                disabled={busy || finished}
                onValueChange={(next) => next && void changeMode(next as NodeMode)}
                options={[
                  { value: "sync", label: t("dashboard:competitionFlow.modeSync") },
                  { value: "async", label: t("dashboard:competitionFlow.modeAsync") },
                ]}
              />
            </FormField>
          </div>

          <div className="node-panel__section">
            <h4 className="node-panel__section-title">{t("dashboard:competitionFlow.node.teamsTitle")}</h4>
            <div className="node-panel__grid">
              <FormField label={t("dashboard:competitionFlow.home")}>
                <EntitySelect
                  value={homeId || NONE}
                  disabled={finished}
                  onValueChange={(next) => setHomeId(!next || next === NONE ? "" : next)}
                  options={selectOptions}
                  placeholder={t("dashboard:competitionFlow.node.pickTeam")}
                />
              </FormField>
              <FormField label={t("dashboard:competitionFlow.away")}>
                <EntitySelect
                  value={awayId || NONE}
                  disabled={finished}
                  onValueChange={(next) => setAwayId(!next || next === NONE ? "" : next)}
                  options={selectOptions}
                  placeholder={t("dashboard:competitionFlow.node.pickTeam")}
                />
              </FormField>
            </div>
            <Toolbar>
              <Button size="sm" disabled={busy || finished || !dirty} onClick={() => saveTeams()}>
                {t("dashboard:competitionFlow.node.saveTeams")}
              </Button>
            </Toolbar>
          </div>

          <div className="node-panel__section">
            <h4 className="node-panel__section-title">{t("dashboard:competitionFlow.node.wbdTitle")}</h4>
            <Text muted>{t("dashboard:competitionFlow.node.finishViaLobbyHint")}</Text>
            <Toolbar>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || finished || !hasTeams}
                onClick={() => void wbd("home")}
              >
                {t("dashboard:competitionFlow.node.wbd", { team: homeName })}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || finished || !hasTeams}
                onClick={() => void wbd("away")}
              >
                {t("dashboard:competitionFlow.node.wbd", { team: awayName })}
              </Button>
            </Toolbar>
            {dirty ? <Text muted>{t("dashboard:competitionFlow.node.saveFirst")}</Text> : null}
          </div>
        </Stack>
      </TabsContent>

      <TabsContent value="rundown">
        {mode === "async" ? (
          <BracketNodeSeriesRundown
            nodeId={node.id}
            editionId={editionId}
            round={round}
            homeId={savedHome}
            awayId={savedAway}
            teamLabel={teamLabel}
            lobbies={lobbies}
            timezone={timezone}
            matchIndex={node.index}
            onChanged={onChanged}
            onLobbiesChanged={onLobbiesChanged}
            onGoToSetup={() => setTab("setup")}
          />
        ) : (
        <BracketNodeRundown
          editionId={editionId}
          lobbies={lobbies}
          lobbyId={rundownId}
          onLobbyChange={setRundownLobbyId}
          round={round}
          homeId={savedHome}
          awayId={savedAway}
          teamLabel={teamLabel}
          nodeId={node.id}
          matchIndex={node.index}
          finished={finished}
          onChanged={onChanged}
          onGoToLobbies={() => setTab("lobbies")}
        />
        )}
      </TabsContent>
    </Tabs>
  )
}
