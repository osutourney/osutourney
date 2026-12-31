import { activeDraftStep, type NodeDraft } from '@osutourney/rules/node-draft';
import { availableMapSlots, draftChatPrompt, matchLiveStateText } from '@osutourney/rules/referee-helpers';
import { refereeRulesFacts, timerSecondsForDraftStep } from '@osutourney/rules/referee-rules-facts';
import { Button, Panel, Text, Toolbar } from "@osutourney/ui"
import { IconCheck, IconCopy, IconSend } from "@tabler/icons-react"
import { useMemo, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { RemoteBeatmap } from "../../lib/remote-api"

type MatchStateRailProps = {
  t: (key: RefereeMessageKey) => string
  draft: NodeDraft | null
  rules: Record<string, unknown>
  redTeamName: string
  blueTeamName: string
  beatmaps: RemoteBeatmap[]
  ircChannel: string | null
  onSendCommand: (channel: string, command: string) => Promise<void>
}

/** Live match-state preview beside IRC (copy / send to chat). */
export function MatchStateRail({
  t,
  draft,
  rules,
  redTeamName,
  blueTeamName,
  beatmaps,
  ircChannel,
  onSendCommand,
}: MatchStateRailProps) {
  const [feedback, setFeedback] = useState<"copied" | "sent" | null>(null)

  const liveState = useMemo(() => {
    const step = activeDraftStep(draft)
    const facts = refereeRulesFacts({
      draft,
      lobbySettings: rules,
      roundSettings: rules,
      editionSettings: rules,
    })
    const timerSec = timerSecondsForDraftStep(step?.type, facts.timers, 90)
    const score = draft?.score ?? { red: 0, blue: 0 }
    const nextPick =
      step?.type === "pick" && step.side
        ? step.side === "red"
          ? redTeamName
          : blueTeamName
        : undefined
    const available = availableMapSlots({
      poolSlots: beatmaps.map((bm) => String(bm.slot ?? "")).filter(Boolean),
      usedSlots: [
        ...(draft?.protects ?? []).map((e) => e.slot),
        ...(draft?.bans ?? []).map((e) => e.slot),
        ...(draft?.picks ?? []).map((e) => e.slot),
      ],
    })
    const actingTeam =
      step?.side === "red" ? redTeamName : step?.side === "blue" ? blueTeamName : undefined
    const banOrdinal =
      step?.type === "ban" && step.side
        ? (draft?.bans.filter((entry) => entry.side === step.side).length ?? 0) + 1
        : undefined

    if (step?.type === "protect" && actingTeam) {
      return draftChatPrompt({
        kind: "protect",
        team: actingTeam,
        home: redTeamName,
        away: blueTeamName,
        homeScore: score.red,
        awayScore: score.blue,
        bestOf: facts.bestOf,
      })
    }
    if (step?.type === "ban" && actingTeam) {
      return draftChatPrompt({
        kind: "ban",
        team: actingTeam,
        home: redTeamName,
        away: blueTeamName,
        homeScore: score.red,
        awayScore: score.blue,
        bestOf: facts.bestOf,
        banOrdinal,
      })
    }
    return matchLiveStateText({
      home: redTeamName,
      away: blueTeamName,
      homeScore: score.red,
      awayScore: score.blue,
      nextPick,
      bestOf: facts.bestOf,
      pickSeconds: timerSec,
      availableSlots: available,
      winner: draft?.status === "finished" && score.red !== score.blue
        ? score.red > score.blue ? redTeamName : blueTeamName
        : undefined,
    })
  }, [beatmaps, blueTeamName, draft, redTeamName, rules])

  function flash(kind: "copied" | "sent") {
    setFeedback(kind)
    window.setTimeout(() => setFeedback((prev) => (prev === kind ? null : prev)), 1600)
  }

  async function copyState() {
    await navigator.clipboard.writeText(liveState)
    flash("copied")
  }

  async function sendState() {
    if (!ircChannel) return
    await onSendCommand(ircChannel, liveState)
    flash("sent")
  }

  return (
    <Panel className="ref-state-rail">
      <Panel.Header>
        <Text style={{ fontWeight: 700 }}>{t("stateTitle")}</Text>
      </Panel.Header>
      <Panel.Body>
        <pre className="ref-state-rail__preview">{liveState}</pre>
        <Toolbar className="ref-state-rail__actions">
          <Button size="sm" variant="ghost" onClick={() => void copyState()}>
            {feedback === "copied" ? <IconCheck size={14} /> : <IconCopy size={14} />}
            <span>{feedback === "copied" ? t("copied") : t("helperCopyState")}</span>
          </Button>
          <Button
            size="sm"
            disabled={!ircChannel}
            onClick={() => void sendState()}
          >
            {feedback === "sent" ? <IconCheck size={14} /> : <IconSend size={14} />}
            <span>{feedback === "sent" ? t("stateSent") : t("stateSendChat")}</span>
          </Button>
        </Toolbar>
      </Panel.Body>
    </Panel>
  )
}
