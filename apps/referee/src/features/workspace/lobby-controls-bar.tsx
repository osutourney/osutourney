import { mpCommands } from '@osutourney/rules/referee-helpers';
import { Button, Panel, Text } from "@osutourney/ui"
import {
  IconLock,
  IconLockOpen,
  IconPlayerStop,
  IconRefresh,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import { useState, type ReactNode } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { ChannelIrcState } from "../../lib/irc-bridge"
import { ConfirmActionDialog } from "./confirm-action-dialog"

type LobbyControlsBarProps = {
  t: (key: RefereeMessageKey) => string
  lobbyName: string
  ircChannel: string | null
  channelState?: ChannelIrcState
  /** Countdown controls, unless the draft view already shows them. */
  clock?: ReactNode
  onSendCommand: (channel: string, command: string) => Promise<void>
}

export function LobbyControlsBar({
  t,
  lobbyName,
  ircChannel,
  channelState,
  clock,
  onSendCommand,
}: LobbyControlsBarProps) {
  const [pendingAction, setPendingAction] = useState<"abort" | "close" | null>(null)
  const [actionBusy, setActionBusy] = useState(false)

  const telemetry = channelState?.telemetry
  const playersCount = telemetry?.playersCount ?? channelState?.slots.length ?? 0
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
            {clock}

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
                  variant="destructive"
                  disabled={disabled}
                  onClick={() => setPendingAction("abort")}
                >
                  <IconPlayerStop size={15} />
                  <span>{t("btnAbortMatch")}</span>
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
