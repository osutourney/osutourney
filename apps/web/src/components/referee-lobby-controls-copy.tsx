"use client"

import { mpCommands } from '@osutourney/contracts/referee-helpers';
import { Field, FieldLabel, Input, Panel, Text, Toolbar } from "@osutourney/ui"
import {
  IconHourglass,
  IconHourglassOff,
  IconLock,
  IconLockOpen,
  IconPlayerPlay,
  IconPlayerStop,
  IconRefresh,
  IconX,
} from "@tabler/icons-react"
import { useEffect, useState } from "react"
import { CopyActionButton } from "@/components/copy-action-button"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/**
 * Desktop-style Bancho lobby strip for the web sheet — copy only (no IRC send).
 */
export function RefereeLobbyControlsCopy({
  lobbyName,
  preferredTimerSec,
  setRulesCommand,
}: {
  lobbyName: string
  preferredTimerSec?: number
  /** Prebuilt `!mp set …` for this lobby size. */
  setRulesCommand: string
}) {
  const { t } = useSiteI18n()
  const [timerSec, setTimerSec] = useState(String(preferredTimerSec ?? 120))
  const [startSec, setStartSec] = useState("10")

  useEffect(() => {
    if (preferredTimerSec != null && preferredTimerSec > 0) {
      setTimerSec(String(preferredTimerSec))
    }
  }, [preferredTimerSec])

  const timerValue = Math.max(1, Number(timerSec) || 120)
  const startValue = Math.max(1, Number(startSec) || 10)

  return (
    <div className="referee-lobby-controls">
      <Panel className="referee-lobby-controls__meta">
        <Panel.Body>
          <Text className="referee-lobby-controls__title">{lobbyName}</Text>
          <Text muted className="referee-lobby-controls__hint">
            {t("dashboard:referee.lobbyControls.hint")}
          </Text>
        </Panel.Body>
      </Panel>

      <Panel className="referee-lobby-controls__actions">
        <Panel.Body>
          <div className="referee-lobby-controls__groups">
            <div className="referee-lobby-controls__group">
              <Field>
                <FieldLabel htmlFor="web-ref-timer-sec">
                  {t("dashboard:referee.lobbyControls.timerSec")}
                </FieldLabel>
                <div className="referee-lobby-controls__row">
                  <Input
                    id="web-ref-timer-sec"
                    type="number"
                    min={5}
                    value={timerSec}
                    onChange={(e) => setTimerSec(e.target.value)}
                  />
                  <CopyActionButton
                    text={mpCommands.timer(timerValue)}
                    label={`${timerValue}s`}
                    title={t("dashboard:referee.lobbyControls.timer")}
                    icon={<IconHourglass size={14} aria-hidden />}
                    variant="secondary"
                  />
                  <CopyActionButton
                    text={mpCommands.aborttimer()}
                    label={t("dashboard:referee.lobbyControls.abortTimer")}
                    title={t("dashboard:referee.lobbyControls.abortTimer")}
                    icon={<IconHourglassOff size={14} aria-hidden />}
                  />
                </div>
              </Field>
            </div>

            <div className="referee-lobby-controls__group">
              <Field>
                <FieldLabel htmlFor="web-ref-start-sec">
                  {t("dashboard:referee.lobbyControls.startSec")}
                </FieldLabel>
                <div className="referee-lobby-controls__row">
                  <Input
                    id="web-ref-start-sec"
                    type="number"
                    min={1}
                    value={startSec}
                    onChange={(e) => setStartSec(e.target.value)}
                  />
                  <CopyActionButton
                    text={mpCommands.start(startValue)}
                    label={`${startValue}s`}
                    title={t("dashboard:referee.lobbyControls.start")}
                    icon={<IconPlayerPlay size={14} aria-hidden />}
                    variant="default"
                  />
                  <CopyActionButton
                    text={mpCommands.abort()}
                    label={t("dashboard:referee.lobbyControls.abort")}
                    title={t("dashboard:referee.lobbyControls.abort")}
                    icon={<IconPlayerStop size={14} aria-hidden />}
                    variant="destructive"
                  />
                </div>
              </Field>
            </div>

            <div className="referee-lobby-controls__group">
              <Text muted className="referee-lobby-controls__group-label">
                {t("dashboard:referee.lobbyControls.room")}
              </Text>
              <Toolbar className="referee-lobby-controls__row">
                <CopyActionButton
                  text={setRulesCommand}
                  label={t("dashboard:referee.setupSet")}
                  title={t("dashboard:referee.setupSet")}
                />
                <CopyActionButton
                  text={mpCommands.settings()}
                  label={t("dashboard:referee.lobbyControls.settings")}
                  title={t("dashboard:referee.lobbyControls.settings")}
                  icon={<IconRefresh size={14} aria-hidden />}
                />
                <CopyActionButton
                  text={mpCommands.lock()}
                  label={t("dashboard:referee.lobbyControls.lock")}
                  title={t("dashboard:referee.lobbyControls.lock")}
                  icon={<IconLock size={14} aria-hidden />}
                  variant="ghost"
                />
                <CopyActionButton
                  text={mpCommands.unlock()}
                  label={t("dashboard:referee.lobbyControls.unlock")}
                  title={t("dashboard:referee.lobbyControls.unlock")}
                  icon={<IconLockOpen size={14} aria-hidden />}
                  variant="ghost"
                />
                <CopyActionButton
                  text={mpCommands.close()}
                  label={t("dashboard:referee.lobbyControls.close")}
                  title={t("dashboard:referee.lobbyControls.close")}
                  icon={<IconX size={14} aria-hidden />}
                  variant="ghost"
                />
              </Toolbar>
            </div>
          </div>
        </Panel.Body>
      </Panel>
    </div>
  )
}
