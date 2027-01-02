import {
  announcementText,
  startingSoonText,
  streamTitle
} from '@osutourney/rules/referee-helpers';
import { Button, Panel, Text, Toolbar } from "@osutourney/ui"
import { IconCheck, IconCopy } from "@tabler/icons-react"
import { useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"

type BroadcastInput = {
  tournament: string
  stage?: string
  home: string
  away: string
  homeSeed?: number | null
  awaySeed?: number | null
  eventLabel?: string
  streamUrl?: string
  when?: string
  /** Discord `<@id>` pings for starting-soon paste. */
  inviteHint?: string
  templates?: Record<string, string>
}

type BroadcastStripProps = {
  t: (key: RefereeMessageKey) => string
  stream: BroadcastInput
}

async function copyText(text: string) {
  await navigator.clipboard.writeText(text)
}

function CopyBtn({
  label,
  text,
  copiedLabel,
}: {
  label: string
  text: string
  copiedLabel: string
}) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={!text.trim()}
      onClick={() => {
        void copyText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1600)
        })
      }}
    >
      {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
      <span>{copied ? copiedLabel : label}</span>
    </Button>
  )
}

export function BroadcastStrip({
  t,
  stream,
}: BroadcastStripProps) {
  const soon = startingSoonText(stream)

  return (
    <Panel className="ref-broadcast">
      <Panel.Body>
        <div className="ref-broadcast__row">
          <div className="ref-broadcast__text">
            <Text style={{ fontWeight: 600 }}>{t("broadcastTitle")}</Text>
            <Text muted>{t("broadcastHint")}</Text>
          </div>
          <Toolbar className="ref-broadcast__actions">
            <CopyBtn
              label={t("streamTitle")}
              text={streamTitle(stream)}
              copiedLabel={t("copied")}
            />
            <CopyBtn
              label={t("announcement")}
              text={announcementText(stream)}
              copiedLabel={t("copied")}
            />
            <CopyBtn
              label={t("startingSoon")}
              text={soon}
              copiedLabel={t("copied")}
            />
          </Toolbar>
        </div>
      </Panel.Body>
    </Panel>
  )
}
