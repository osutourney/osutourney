"use client"

import { mpCommands } from '@osutourney/rules/referee-helpers';
import { Panel, Text, Toolbar } from "@osutourney/ui"
import {
  IconLock,
  IconLockOpen,
  IconPlayerStop,
  IconRefresh,
  IconX,
} from "@tabler/icons-react"
import type { ReactNode } from "react"
import { CopyActionButton } from "@/components/copy-action-button"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/**
 * Desktop-style Bancho lobby strip for the web sheet — copy only (no IRC send).
 */
export function RefereeLobbyControlsCopy({
  lobbyName,
  clock,
  setRulesCommand,
}: {
  lobbyName: string
  /** Countdown controls, unless the draft view already shows them. */
  clock?: ReactNode
  /** Prebuilt `!mp set …` for this lobby size. */
  setRulesCommand: string
}) {
  const { t } = useSiteI18n()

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
            {clock}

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
                  text={mpCommands.abort()}
                  label={t("dashboard:referee.lobbyControls.abort")}
                  title={t("dashboard:referee.lobbyControls.abort")}
                  icon={<IconPlayerStop size={14} aria-hidden />}
                  variant="destructive"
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
