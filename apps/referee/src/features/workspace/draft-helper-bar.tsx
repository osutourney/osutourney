import { gamemodeIndex } from '@osutourney/contracts/beatmap-stats';
import { activeDraftStep, type NodeDraft } from '@osutourney/contracts/node-draft';
import { mpCommands, mpMapBlock } from '@osutourney/contracts/referee-helpers';
import { refereeRulesFacts, timerSecondsForDraftStep } from '@osutourney/contracts/referee-rules-facts';
import { Button, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import {
  IconHourglass,
  IconHourglassOff,
  IconMap,
} from "@tabler/icons-react"
import { useMemo } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { beatmapOsuId, type RemoteBeatmap } from "../../lib/remote-api"

type DraftHelperBarProps = {
  t: (key: RefereeMessageKey) => string
  draft: NodeDraft | null
  rules: Record<string, unknown>
  redTeamName: string
  blueTeamName: string
  beatmaps: RemoteBeatmap[]
  ircChannel: string | null
  onSendCommand: (channel: string, command: string) => Promise<void>
}

/** Contextual Bancho actions driven by the active draft step (timer / load map). */
export function DraftHelperBar({
  t,
  draft,
  rules,
  redTeamName,
  blueTeamName,
  beatmaps,
  ircChannel,
  onSendCommand,
}: DraftHelperBarProps) {
  const step = activeDraftStep(draft)
  const facts = useMemo(
    () =>
      refereeRulesFacts({
        draft,
        lobbySettings: rules,
        roundSettings: rules,
        editionSettings: rules,
      }),
    [draft, rules],
  )
  const timerSec = timerSecondsForDraftStep(step?.type, facts.timers, 90)

  const lastPick = draft?.picks.at(-1)
  const nextMap =
    lastPick?.beatmap_id != null
      ? beatmaps.find((bm) => String(beatmapOsuId(bm)) === String(lastPick.beatmap_id))
      : undefined

  const disabled = !ircChannel
  const stepLabel = step
    ? `${step.type}${step.side ? ` · ${step.side === "red" ? redTeamName : blueTeamName}` : ""}`
    : t("helperIdle")

  async function run(cmd: string) {
    if (!ircChannel) return
    await onSendCommand(ircChannel, cmd)
  }

  async function loadNextMap() {
    if (!ircChannel || !nextMap) return
    const lines = mpMapBlock({
      beatmapId: beatmapOsuId(nextMap),
      slot: nextMap.slot,
      timerSeconds: timerSec,
      mode: gamemodeIndex(nextMap.gamemode),
    }).split("\n")
    for (const line of lines) await onSendCommand(ircChannel, line)
  }

  return (
    <Panel>
      <Panel.Header>
        <Toolbar>
          <Text style={{ fontWeight: 700 }}>{t("helperTitle")}</Text>
          <Text muted style={{ fontSize: "0.8125rem" }}>
            {stepLabel}
          </Text>
          <Text
            className="ref-next-action__timer"
            style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
          >
            {t("helperTimer")} {timerSec}s
          </Text>
        </Toolbar>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="tight">
          <Toolbar>
            <Button
              size="sm"
              variant="secondary"
              disabled={disabled}
              title={t("btnStartTimer")}
              onClick={() => void run(mpCommands.timer(timerSec))}
            >
              <IconHourglass size={14} />
              <span>
                {t("helperTimer")} {timerSec}s
              </span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled}
              title={t("btnAbortTimer")}
              onClick={() => void run("!mp aborttimer")}
            >
              <IconHourglassOff size={14} />
              <span>{t("helperAbortTimer")}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || !nextMap}
              onClick={() => void loadNextMap()}
            >
              <IconMap size={14} />
              <span>
                {nextMap ? `${t("actionLoadMp")} ${String(nextMap.slot ?? "")}` : t("actionLoadMp")}
              </span>
            </Button>
          </Toolbar>
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
