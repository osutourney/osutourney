import {
  activeDraftStep,
  mpCommands,
  mpMapBlock,
  refereeRulesFacts,
  timerSecondsForDraftStep,
  type NodeDraft,
} from "@osutourney/contracts"
import { Button, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import {
  IconHourglass,
  IconHourglassOff,
  IconMap,
  IconUserPlus,
} from "@tabler/icons-react"
import { useMemo } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { beatmapOsuId, playerOsuUsername, type RemoteBeatmap, type RemotePlayer } from "../../lib/remote-api"

type DraftHelperBarProps = {
  t: (key: RefereeMessageKey) => string
  draft: NodeDraft | null
  rules: Record<string, unknown>
  redTeamName: string
  blueTeamName: string
  redRoster: RemotePlayer[]
  blueRoster: RemotePlayer[]
  streamerNames?: string[]
  beatmaps: RemoteBeatmap[]
  ircChannel: string | null
  onSendCommand: (channel: string, command: string) => Promise<void>
}

/** Contextual Bancho actions driven by the active draft step (timer / load map / invites). */
export function DraftHelperBar({
  t,
  draft,
  rules,
  redTeamName,
  blueTeamName,
  redRoster,
  blueRoster,
  streamerNames = [],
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

  async function inviteList(players: RemotePlayer[]) {
    if (!ircChannel) return
    for (const player of players) {
      const name = playerOsuUsername(player).trim()
      if (!name) continue
      await onSendCommand(ircChannel, mpCommands.invite(name))
    }
  }

  async function loadNextMap() {
    if (!ircChannel || !nextMap) return
    const lines = mpMapBlock({
      beatmapId: beatmapOsuId(nextMap),
      slot: nextMap.slot,
      timerSeconds: timerSec,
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

          <Toolbar>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || redRoster.length === 0}
              onClick={() => void inviteList(redRoster)}
            >
              <IconUserPlus size={14} />
              <span>{t("helperInviteRed")}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || blueRoster.length === 0}
              onClick={() => void inviteList(blueRoster)}
            >
              <IconUserPlus size={14} />
              <span>{t("helperInviteBlue")}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || streamerNames.length === 0}
              onClick={() => {
                if (!ircChannel) return
                void (async () => {
                  for (const name of streamerNames) {
                    await onSendCommand(ircChannel, mpCommands.addref(name))
                  }
                })()
              }}
            >
              <IconUserPlus size={14} />
              <span>{t("helperInviteStreamer")}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => void inviteList([...redRoster, ...blueRoster])}
            >
              <IconUserPlus size={14} />
              <span>{t("inviteAll")}</span>
            </Button>
          </Toolbar>
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
