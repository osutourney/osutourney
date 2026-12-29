"use client"

import type { ScreeningAppealMessage } from '@osutourney/contracts/screening-appeal';
import { Stack, Text } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { formatDateTime } from "@/lib/format-date"
import "./appeal-thread.css"

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function isImage(contentType: string): boolean {
  return contentType.startsWith("image/")
}

/** Conversation between the player and staff, with evidence attachments. Shared by site and dashboard. */
export function AppealThread({ messages }: { messages: Array<Partial<ScreeningAppealMessage>> }) {
  const { t, lng } = useSiteI18n()

  if (messages.length === 0) return <Text muted>{t("screening.noMessages")}</Text>

  return (
    <Stack spacing="tight" className="appeal-thread">
      {messages.map((entry, index) => {
        const role = entry.authorRole === "player" ? "player" : "staff"
        const attachments = entry.attachments ?? []
        return (
          <div key={`${entry.createdAt ?? index}-${index}`} className={`appeal-thread__message appeal-thread__message--${role}`}>
            <div className="appeal-thread__meta">
              <strong>{t(`screening.role.${role}`)}</strong>
              {entry.via ? <span>{t(`screening.via.${entry.via}`)}</span> : null}
              {entry.createdAt ? <span>{formatDateTime(entry.createdAt, { locale: lng })}</span> : null}
            </div>
            <Text className="appeal-thread__text">{entry.message || "—"}</Text>
            {attachments.length > 0 ? (
              <ul className="appeal-thread__files" aria-label={t("screening.attachments")}>
                {attachments.map((file) => (
                  <li key={file.url} className="appeal-thread__file">
                    {isImage(file.contentType) ? (
                      <a href={file.url} target="_blank" rel="noreferrer noopener">
                        <img src={file.url} alt={file.name} className="appeal-thread__thumb" loading="lazy" />
                      </a>
                    ) : null}
                    <a href={file.url} target="_blank" rel="noreferrer noopener">
                      {file.name}
                    </a>
                    <span className="appeal-thread__size">{formatSize(file.size)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )
      })}
    </Stack>
  )
}
