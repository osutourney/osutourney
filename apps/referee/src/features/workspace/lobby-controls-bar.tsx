import { mpCommands } from '@osutourney/contracts/referee-helpers';
import { Button, Field, FieldLabel, Input, Panel, Text } from "@osutourney/ui"
import {
  IconHourglass,
  IconHourglassOff,
  IconLock,
  IconLockOpen,
  IconPlayerPlay,
  IconPlayerStop,
  IconRefresh,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import { useEffect, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { ChannelIrcState } from "../../lib/irc-bridge"
import { ConfirmActionDialog } from "./confirm-action-dialog"

type LobbyControlsBarProps = {
  t: (key: RefereeMessageKey) => string
  lobbyName: string
  ircChannel: string | null
  channelState?: ChannelIrcState
  /** Preferred draft-step timer (protect/ban/pick) from rules. */
  preferredTimerSec?: number
  onSendCommand: (channel: string, command: string) => Promise<void>
}

export function LobbyControlsBar({
  t,
  lobbyName,
  ircChannel,
  channelState,
  preferredTimerSec,
  onSendCommand,
}: LobbyControlsBarProps) {
  const [timerSec, setTimerSec] = useState(String(preferredTimerSec ?? 120))
  const [startSec, setStartSec] = useState("10")
  const [countdown, setCountdown] = useState(0)
  const [pendingAction, setPendingAction] = useState<"abort" | "close" | null>(null)
  const [actionBusy, setActionBusy] = useState(false)

  useEffect(() => {
    if (preferredTimerSec != null && preferredTimerSec > 0) {
      setTimerSec(String(preferredTimerSec))
    }
  }, [preferredTimerSec])

  useEffect(() => {
    if (countdown <= 0) return
    const id = setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(id)
  }, [countdown])

  const telemetry = channelState?.telemetry
  const playersCount = telemetry?.playersCount ?? channelState?.slots.length ?? 0
  const formattedCountdown =
    countdown > 0
      ? `${Math.floor(countdown / 60)}:${String(countdown % 60).padStart(2, "0")}`
      : t("lobbyTelemetryNoTimer")

  const disabled = !ircChannel

  async function run(cmd: string) {
    if (!ircChannel) return
    await onSendCommand(ircChannel, cmd)
  }

  async function confirmPending() {
    if (!pendingAction) return
    setActionBusy(true)
    try {
      if (pendingAction === "abort") {
        await run(mpCommands.abort())
      } else {
        await run(mpCommands.close())
      }
      setPendingAction(null)
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <div className="ref-brigitta-strip">
      {/* Left: Room telemetry card (Brigitta-style) */}
      <Panel className="ref-telemetry-card">
        <Panel.Body>
          <div className="ref-telemetry__title">{telemetry?.roomName ?? lobbyName}</div>
          <div className="ref-telemetry__meta">
            <span>
              <IconUsers size={14} /> {t("lobbyTelemetryPlayers")}: <strong>{playersCount}</strong>
            </span>
            <span>
              <IconHourglass size={14} /> <strong>{formattedCountdown}</strong>
            </span>
            <span>
              {t("lobbyTelemetryFormat")}: <strong>{telemetry?.teamMode ?? "—"}</strong>
            </span>
            <span>
              {t("lobbyTelemetryWinCond")}: <strong>{telemetry?.winCondition ?? "—"}</strong>
            </span>
            {telemetry?.activeMods ? (
              <span>
                {t("lobbyTelemetryMods")}: <strong>{telemetry.activeMods}</strong>
              </span>
            ) : null}
          </div>
          {telemetry?.beatmapText ? (
            <Text muted style={{ fontSize: "0.75rem", marginTop: "0.35rem" }}>
              {telemetry.beatmapText}
            </Text>
          ) : null}
        </Panel.Body>
      </Panel>

      <Panel className="ref-timer-card">
        <Panel.Body>
          <div className="ref-timer-card__groups">
            <div className="ref-timer-card__group">
              <Field>
                <FieldLabel htmlFor="ref-timer-sec">{t("timerSecondsLabel")}</FieldLabel>
                <div className="ref-timer-card__row">
                  <Input
                    id="ref-timer-sec"
                    type="number"
                    min={5}
                    value={timerSec}
                    onChange={(e) => setTimerSec(e.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={disabled}
                    title={t("btnStartTimer")}
                    onClick={() => {
                      const sec = Math.max(1, Number(timerSec) || 120)
                      setCountdown(sec)
                      void run(mpCommands.timer(sec))
                    }}
                  >
                    <IconHourglass size={15} />
                    <span>{timerSec}s</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    title={t("btnAbortTimer")}
                    onClick={() => {
                      setCountdown(0)
                      void run("!mp aborttimer")
                    }}
                  >
                    <IconHourglassOff size={15} />
                  </Button>
                </div>
              </Field>
            </div>

            <div className="ref-timer-card__group">
              <Field>
                <FieldLabel htmlFor="ref-start-sec">{t("startSecondsLabel")}</FieldLabel>
                <div className="ref-timer-card__row">
                  <Input
                    id="ref-start-sec"
                    type="number"
                    min={1}
                    value={startSec}
                    onChange={(e) => setStartSec(e.target.value)}
                  />
                  <Button
                    size="sm"
                    disabled={disabled}
                    title={`${t("btnStartMatch")} (!mp start)`}
                    onClick={() => {
                      const sec = Math.max(1, Number(startSec) || 10)
                      setCountdown(sec)
                      void run(mpCommands.start(sec))
                    }}
                  >
                    <IconPlayerPlay size={15} />
                    <span>{startSec}s</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={disabled}
                    title={`${t("btnAbortMatch")} (!mp abort)`}
                    onClick={() => setPendingAction("abort")}
                  >
                    <IconPlayerStop size={15} />
                  </Button>
                </div>
              </Field>
            </div>

            <div className="ref-timer-card__group ref-timer-card__group--room">
              <Text muted style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                {t("lobbyRoomActions")}
              </Text>
              <div className="ref-timer-card__row">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={disabled}
                  title={`${t("btnSettings")} (!mp settings)`}
                  onClick={() => void run(mpCommands.settings())}
                >
                  <IconRefresh size={15} />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  title={`${t("btnLock")} (!mp lock)`}
                  onClick={() => void run(mpCommands.lock())}
                >
                  <IconLock size={15} />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  title={`${t("btnUnlock")} (!mp unlock)`}
                  onClick={() => void run(mpCommands.unlock())}
                >
                  <IconLockOpen size={15} />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  title={`${t("btnCloseLobby")} (!mp close)`}
                  onClick={() => setPendingAction("close")}
                >
                  <IconX size={15} />
                </Button>
              </div>
            </div>
          </div>
        </Panel.Body>
      </Panel>

      <ConfirmActionDialog
        open={pendingAction === "abort"}
        title={t("abortMatchConfirmTitle")}
        body={t("abortMatchConfirmBody")}
        cancelLabel={t("cancel")}
        confirmLabel={t("btnAbortMatch")}
        busy={actionBusy}
        onOpenChange={(open) => !open && setPendingAction(null)}
        onConfirm={confirmPending}
      />
      <ConfirmActionDialog
        open={pendingAction === "close"}
        title={t("closeLobbyConfirmTitle")}
        body={t("closeLobbyConfirmBody")}
        cancelLabel={t("cancel")}
        confirmLabel={t("btnCloseLobby")}
        busy={actionBusy}
        onOpenChange={(open) => !open && setPendingAction(null)}
        onConfirm={confirmPending}
      />
    </div>
  )
}
