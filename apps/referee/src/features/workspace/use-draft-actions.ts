import { gamemodeIndex } from "@osutourney/rules/beatmap-stats"
import { forcedRollChoice, type DraftSide, type NodeDraft, type RollChoice } from "@osutourney/rules/node-draft"
import { mpMapBlock } from "@osutourney/rules/referee-helpers"
import { timerSecondsForDraftStep, type RefereeRulesFacts } from "@osutourney/rules/referee-rules-facts"
import type { DraftEditChange } from "@osutourney/ui"
import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { beatmapOsuId, type RefereeRemoteClient, type RemoteBeatmap } from "../../lib/remote-api"
import { roundDraftRules } from "../../lib/round-draft-rules"

type DraftActionsInput = {
  lobbyId: string
  matchId: string | number | null | undefined
  remote: RefereeRemoteClient
  draft: NodeDraft | null
  round: unknown
  editionSettings: Record<string, unknown>
  facts: RefereeRulesFacts
  homeTeamId: string | number | null | undefined
  awayTeamId: string | number | null | undefined
  targetMappoolId: unknown
  ircChannel: string | null
  sendCommand: (channel: string, command: string) => Promise<void>
}

export function useDraftActions({
  lobbyId,
  matchId,
  remote,
  draft,
  round,
  editionSettings,
  facts,
  homeTeamId,
  awayTeamId,
  targetMappoolId,
  ircChannel,
  sendCommand,
}: DraftActionsInput) {
  const qc = useQueryClient()
  const [draftBusy, setDraftBusy] = useState(false)
  const [autoLoadOnPick, setAutoLoadOnPick] = useState(true)

  async function runDraftAction(
    job: () => Promise<unknown>,
    extraInvalidations?: () => void,
  ) {
    setDraftBusy(true)
    try {
      await job()
      void qc.invalidateQueries({ queryKey: ["ref-lobby-draft", lobbyId] })
      extraInvalidations?.()
    } finally {
      setDraftBusy(false)
    }
  }

  async function handleDraftStartWithSide(side: DraftSide) {
    const homeId = homeTeamId != null ? String(homeTeamId) : ""
    const awayId = awayTeamId != null ? String(awayTeamId) : ""
    await runDraftAction(async () => {
      if (!draft) {
        if (homeId && awayId) {
          await remote.patchDraftSides(lobbyId, {
            red_team_id: homeId,
            blue_team_id: awayId,
          })
        }
        await remote.draftAction(lobbyId, "start", {
          mode: "manual",
          ...(targetMappoolId != null ? { mappool_id: Number(targetMappoolId) } : {}),
          rules: roundDraftRules(
            round as Record<string, unknown> | null,
            editionSettings,
          ),
        })
      }
      await remote.draftAction(lobbyId, "roll", {
        red: side === "red" ? 100 : 0,
        blue: side === "blue" ? 100 : 0,
      })
      const forced = forcedRollChoice(facts.rollOutcome)
      if (forced) {
        await remote.draftAction(lobbyId, "choice", { choice: forced })
      }
    })
  }

  async function handleDraftChoice(choice: RollChoice) {
    await runDraftAction(() => remote.draftAction(lobbyId, "choice", { choice }))
  }

  async function handleDraftMap(
    action: "protect" | "ban" | "pick",
    side: DraftSide,
    bm: RemoteBeatmap,
  ) {
    await runDraftAction(async () => {
      await remote.draftAction(lobbyId, action, {
        side,
        beatmap_id: beatmapOsuId(bm),
        slot: bm.slot,
      })
    })
    if (action === "pick" && autoLoadOnPick && ircChannel) {
      const timerSec = timerSecondsForDraftStep("pick", facts.timers, facts.timers.pickSec ?? 90)
      const lines = mpMapBlock({
        beatmapId: beatmapOsuId(bm),
        slot: bm.slot,
        timerSeconds: timerSec,
        mode: gamemodeIndex(bm.gamemode),
      }).split("\n")
      for (const line of lines) await sendCommand(ircChannel, line)
    }
  }

  function handleDraftStep(action: Parameters<RefereeRemoteClient["draftAction"]>[1]) {
    return runDraftAction(() => remote.draftAction(lobbyId, action))
  }

  function handleDraftEdit({ beatmap_id, ...change }: DraftEditChange) {
    return runDraftAction(() =>
      remote.draftAction(lobbyId, "edit", {
        ...change,
        ...(beatmap_id === undefined ? {} : { beatmap_id: String(beatmap_id) }),
      }),
    )
  }

  function handleDraftPlay(winner: DraftSide) {
    void runDraftAction(
      () => remote.draftAction(lobbyId, "play", { winner }),
      () => {
        if (matchId != null) {
          void qc.invalidateQueries({
            queryKey: ["ref-match-scores", String(matchId)],
          })
        }
      },
    )
  }

  return {
    draftBusy,
    autoLoadOnPick,
    setAutoLoadOnPick,
    handleDraftStartWithSide,
    handleDraftChoice,
    handleDraftStep,
    handleDraftMap,
    handleDraftPlay,
    handleDraftEdit,
  }
}
