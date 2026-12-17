"use client"

import { Panel, Text, Toolbar } from "@osutourney/ui"
import { CopyActionButton } from "@/components/copy-action-button"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Live chat-line preview — copy only (web has no IRC send). */
export function RefereeStateRail({ text }: { text: string }) {
  const { t } = useSiteI18n()
  return (
    <Panel className="referee-state-rail">
      <Panel.Header>
        <Text style={{ fontWeight: 700 }}>{t("dashboard:referee.stateTitle")}</Text>
      </Panel.Header>
      <Panel.Body>
        <pre className="referee-state-rail__preview">{text || "—"}</pre>
        <Toolbar className="referee-state-rail__actions">
          <CopyActionButton
            text={text}
            label={t("dashboard:referee.copyState")}
            title={t("dashboard:referee.copyState")}
            disabled={!text}
          />
        </Toolbar>
      </Panel.Body>
    </Panel>
  )
}
