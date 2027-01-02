import { messageTemplateSchema, type MessageTemplate } from "@osutourney/contracts/message-templates"
import { MESSAGE_PLACEHOLDERS } from "@osutourney/rules/message-defaults"
import { changedMessageTemplate, renderMessage, resolveMessageTemplate } from "@osutourney/rules/message-templates"
import { DISCORD_MESSAGE_MAX, previewValues, resultsMessage } from "@osutourney/rules/results-message"
import {
  Button, Dialog, DialogContent, DialogHeader, DialogTitle, DiscordPreview, MessageTemplateEditor,
} from "@osutourney/ui"
import { useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"

export type LocalResultsInput = Parameters<typeof resultsMessage>[0]

const FIELDS = [
  "content", "title", "description", "footer", "url", "author", "authorIcon", "thumbnail", "image", "redEmoji",
  "blueEmoji", "enabled", "color", "colorEdition", "colorWinner", "colorCustom", "fields", "fieldName", "fieldValue",
  "fieldInline", "addField", "removeField", "timestamp", "advanced", "placeholders", "preview", "unknown",
] as const

const storageKey = (editionId: string) => `referee.resultsMessage.${editionId}`

function readStored(editionId: string): MessageTemplate {
  try {
    return messageTemplateSchema.parse(JSON.parse(localStorage.getItem(storageKey(editionId)) ?? "{}"))
  } catch (error) {
    console.warn("Saved results format is not readable:", error)
    return {}
  }
}

/** The results message of a local edition, with the format this device keeps and its editor. */
export function useLocalResults({
  t, editionId, input,
}: {
  t: (key: RefereeMessageKey) => string
  editionId: string
  input: LocalResultsInput
}) {
  const [open, setOpen] = useState(false)
  const [stored, setStored] = useState(() => readStored(editionId))
  const language = t("localeCode") === "es" ? "es" : "en"
  const template = resolveMessageTemplate("match_results", language, stored)
  const text = resultsMessage(input, stored, language)

  function save(next: MessageTemplate) {
    setStored(next)
    localStorage.setItem(storageKey(editionId), JSON.stringify(next))
  }

  const labels = Object.fromEntries(FIELDS.map((name) => [name, t(`msgField_${name}`)])) as Record<
    (typeof FIELDS)[number], string
  >

  return {
    text,
    tooLong: text.length > DISCORD_MESSAGE_MAX,
    editor: (
      <>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{t("resultsFormatEdit")}</Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("resultsFormatTitle")}</DialogTitle>
            </DialogHeader>
            <MessageTemplateEditor
              results
              template={template}
              placeholders={MESSAGE_PLACEHOLDERS.match_results}
              labels={labels}
              onChange={(patch) => save(changedMessageTemplate("match_results", language, { ...template, ...patch }) ?? {})}
              preview={
                <DiscordPreview
                  label={labels.preview}
                  locale={language}
                  message={renderMessage(
                    template, previewValues(template, { language }),
                    { color: "#7cc4ff", winnerColor: 0xed4245 }, new Date(),
                  )}
                />
              }
            />
            <Button variant="outline" disabled={!Object.keys(stored).length} onClick={() => save({})}>
              {t("resultsFormatReset")}
            </Button>
            <Button onClick={() => setOpen(false)}>{t("resultsFormatDone")}</Button>
          </DialogContent>
        </Dialog>
      </>
    ),
  }
}
