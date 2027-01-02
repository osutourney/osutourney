"use client"

import { IconCheck, IconCopy, IconSend } from "@tabler/icons-react"
import { useState } from "react"
import { Button } from "../components/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../components/collapsible"

export type MatchNoticeItem = {
  key: string
  title: string
  /** The message to paste; empty when there is nothing to say yet. */
  text: string
  /** Why the bot cannot send it, already translated. */
  blocked?: string
  /** What happened last time, already translated. */
  status?: string
  failed?: boolean
  sending?: boolean
}

export type MatchNoticesLabels = { title: string; copy: string; copied: string; send: string; preview: string }

/** The notices of a match, each one to copy or to send with the bot. */
export function MatchNotices({
  items, labels, onSend, onCopyError,
}: {
  items: readonly MatchNoticeItem[]
  labels: MatchNoticesLabels
  /** Absent where there is no bot, as in local mode. */
  onSend?: (key: string) => void
  onCopyError?: (error: unknown) => void
}) {
  const [copied, setCopied] = useState<string | null>(null)

  async function copy(item: MatchNoticeItem) {
    try {
      await navigator.clipboard.writeText(item.text)
      setCopied(item.key)
      setTimeout(() => setCopied(null), 1600)
    } catch (error) {
      onCopyError?.(error)
    }
  }

  return (
    <section className="match-notices" aria-label={labels.title}>
      <strong>{labels.title}</strong>
      {items.map((item) => (
        <div key={item.key} className="match-notices__item">
          <div className="match-notices__head">
            <span>{item.title}</span>
            <div className="match-notices__actions">
              <Button size="sm" variant="outline" disabled={!item.text} onClick={() => void copy(item)}>
                {copied === item.key ? <IconCheck size={14} /> : <IconCopy size={14} />}
                {copied === item.key ? labels.copied : labels.copy}
              </Button>
              {onSend ? (
                <Button size="sm" disabled={Boolean(item.blocked)} loading={item.sending} onClick={() => onSend(item.key)}>
                  <IconSend size={14} /> {labels.send}
                </Button>
              ) : null}
            </div>
          </div>
          {item.blocked ? <p className="match-notices__note">{item.blocked}</p> : null}
          {item.status ? (
            <p className={item.failed ? "match-notices__note match-notices__note--failed" : "match-notices__note"} role="status">
              {item.status}
            </p>
          ) : null}
          {item.text ? (
            <Collapsible>
              <CollapsibleTrigger className="match-notices__more">{labels.preview}</CollapsibleTrigger>
              <CollapsibleContent>
                <pre className="match-notices__text">{item.text}</pre>
              </CollapsibleContent>
            </Collapsible>
          ) : null}
        </div>
      ))}
    </section>
  )
}
