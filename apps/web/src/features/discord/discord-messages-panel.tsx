"use client"

import {
  MESSAGE_TYPES, type MessageTemplate, type MessageTemplatesView, type MessageType,
} from "@osutourney/contracts/message-templates"
import {
  changedMessageTemplate, renderMessage, resolveMessageTemplate,
} from "@osutourney/rules/message-templates"
import { MESSAGE_PLACEHOLDERS, sampleValues } from "@osutourney/rules/message-defaults"
import { previewValues } from "@osutourney/rules/results-message"
import {
  Button, DiscordPreview, LoadingState, MessageTemplateEditor, NumberStepper, Select, SelectContent, SelectItem, SelectTrigger,
  SelectValue, Text, Toolbar,
} from "@osutourney/ui"
import { IconRestore, IconSend } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { messageChannel } from "@osutourney/rules/message-channels"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useUnsavedGuard } from "@/features/site-pages/use-unsaved-guard"
import { SettingsSaveBar } from "@/features/settings/settings-card"
import { apiGet, apiSend } from "@/lib/api"

/** The ones nobody sends by hand: the editor says when they go out. */
const AUTOMATIC: ReadonlySet<MessageType> = new Set([
  "match_live", "stream_started", "bracket_advance", "bracket_champion", "mappool_released", "weekly_digest",
])

const FIELD_LABELS = [
  "content", "title", "description", "footer", "url", "author", "authorIcon", "thumbnail", "image", "redEmoji",
  "blueEmoji", "enabled", "color", "colorEdition", "colorWinner", "colorCustom", "fields", "fieldName", "fieldValue",
  "fieldInline", "addField", "removeField", "timestamp", "advanced", "placeholders", "preview",
] as const

/** Every message of the bot in this edition, with an embed builder and its live preview. */
export function DiscordMessagesPanel({ editionId }: { editionId: string }) {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const path = `/dashboard/editions/${editionId}/message-templates`
  const key = ["message-templates", editionId]
  const view = useQuery({ queryKey: key, queryFn: () => apiGet<MessageTemplatesView>(path) })
  const [type, setType] = useState<MessageType>("match_results")
  /** Unsaved templates, whole, by type. */
  const [drafts, setDrafts] = useState<Partial<Record<MessageType, MessageTemplate>>>({})
  const dirty = Object.keys(drafts).length > 0
  useUnsavedGuard(dirty)

  const save = useMutation({
    mutationFn: async (changes: Array<[MessageType, MessageTemplate | null]>) => {
      for (const [changed, template] of changes) await apiSend(path, "PUT", { type: changed, template })
    },
    onSuccess: async (_, changes) => {
      await qc.invalidateQueries({ queryKey: key })
      const saved = new Set<string>(changes.map(([changed]) => changed))
      setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([name]) => !saved.has(name))))
      notify.success(t("dashboard:messageTemplates.saved"))
    },
    onError: (error) => notify.error(error),
  })

  /** Where a test goes; the channel of the message type until another is picked. */
  const [testChannel, setTestChannel] = useState<string | null>(null)
  const test = useMutation({
    mutationFn: (input: { type: MessageType; template: MessageTemplate; channel: string }) =>
      apiSend(`${path}/test`, "POST", input),
    onSuccess: () => notify.success(t("dashboard:messageTemplates.testQueued")),
    onError: (error) => notify.error(error),
  })

  if (view.isLoading) return <LoadingState />
  if (!view.data) {
    return (
      <Toolbar>
        <Text>{t("dashboard:messageTemplates.loadError")}</Text>
        <Button variant="outline" onClick={() => void view.refetch()}>{t("dashboard:messageTemplates.retry")}</Button>
      </Toolbar>
    )
  }

  const { language, templates, color, logo, banner, editionName, channels } = view.data
  const template = drafts[type] ?? resolveMessageTemplate(type, language, templates[type])
  const look = { language, edition: editionName, editionLogo: logo, editionBanner: banner, color }
  const values = type === "match_results"
    ? previewValues(template, look)
    : {
        ...sampleValues(language),
        edition: editionName,
        editionLogo: { raw: logo ?? "" },
        editionBanner: { raw: banner ?? "" },
      }
  const label = (name: string) => t(`dashboard:messageTemplates.field.${name}`)

  const own = messageChannel(type)
  const fallbackChannel = channels.includes(own) ? own : channels[0]
  const channel = testChannel && channels.includes(testChannel) ? testChannel : fallbackChannel
  const schedule = template.schedule ?? { weekday: 1, hour: 12 }
  const edit = (patch: MessageTemplate) => setDrafts((all) => ({ ...all, [type]: { ...template, ...patch } }))
  const weekdayName = (day: number) =>
    new Intl.DateTimeFormat(lng, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2027, 0, 3 + day))

  async function sendTest() {
    if (!channel) return
    const ok = await feedback.confirm({
      title: t("dashboard:messageTemplates.testTitle"),
      description: t("dashboard:messageTemplates.testHint", { channel }),
      confirmLabel: t("dashboard:messageTemplates.test"),
    })
    if (ok) test.mutate({ type, template, channel })
  }

  async function restore() {
    const ok = await feedback.confirm({
      title: t("dashboard:messageTemplates.restoreTitle"),
      description: t("dashboard:messageTemplates.restoreHint"),
      confirmLabel: t("dashboard:messageTemplates.restore"),
      destructive: true,
    })
    if (!ok) return
    setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([name]) => name !== type)))
    if (templates[type]) save.mutate([[type, null]])
  }

  return (
    <div className="discord-setup">
      <Toolbar>
        <Select value={type} onValueChange={(next) => next && setType(next as MessageType)}>
          <SelectTrigger aria-label={t("dashboard:messageTemplates.which")}>
            <SelectValue>{t(`dashboard:messageTemplates.type.${type}`)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {MESSAGE_TYPES.map((item) => (
              <SelectItem key={item} value={item}>
                {t(`dashboard:messageTemplates.type.${item}`)}
                {templates[item] || drafts[item] ? " •" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" disabled={!templates[type] && !drafts[type]} loading={save.isPending} onClick={() => void restore()}>
          <IconRestore size={14} /> {t("dashboard:messageTemplates.restore")}
        </Button>
      </Toolbar>
      <Toolbar>
        {channel ? (
          <>
            <Select value={channel} onValueChange={(next) => next && setTestChannel(next)}>
              <SelectTrigger aria-label={t("dashboard:messageTemplates.testChannel")}>
                <SelectValue>#{channel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {channels.map((item) => <SelectItem key={item} value={item}>#{item}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" loading={test.isPending} onClick={() => void sendTest()}>
              <IconSend size={14} /> {t("dashboard:messageTemplates.test")}
            </Button>
          </>
        ) : (
          <Text muted>{t("dashboard:messageTemplates.testNoChannel")}</Text>
        )}
      </Toolbar>
      <Text muted>{t("dashboard:messageTemplates.hint")}</Text>
      {AUTOMATIC.has(type) ? <Text muted>{t(`dashboard:messageTemplates.about.${type}`)}</Text> : null}
      {type === "weekly_digest" ? (
        <Toolbar>
          <Select value={String(schedule.weekday)} onValueChange={(next) => next && edit({ schedule: { ...schedule, weekday: Number(next) } })}>
            <SelectTrigger aria-label={t("dashboard:messageTemplates.weekday")}>
              <SelectValue>{weekdayName(schedule.weekday)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4, 5, 6, 0].map((day) => <SelectItem key={day} value={String(day)}>{weekdayName(day)}</SelectItem>)}
            </SelectContent>
          </Select>
          <NumberStepper
            aria-label={t("dashboard:messageTemplates.hour")}
            value={schedule.hour}
            min={0}
            max={23}
            unit="h"
            onChange={(next) => edit({ schedule: { ...schedule, hour: Math.min(23, Math.max(0, Math.trunc(Number(next)) || 0)) } })}
          />
        </Toolbar>
      ) : null}
      <MessageTemplateEditor
        key={type}
        template={template}
        onChange={edit}
        placeholders={MESSAGE_PLACEHOLDERS[type]}
        results={type === "match_results"}
        labels={{
          ...(Object.fromEntries(FIELD_LABELS.map((name) => [name, label(name)])) as Record<(typeof FIELD_LABELS)[number], string>),
          unknown: t("dashboard:messageTemplates.unknown", { names: "{names}" }),
        }}
        preview={
          template.enabled === false
            ? <Text muted>{t("dashboard:messageTemplates.off")}</Text>
            : <DiscordPreview
                locale={lng}
                label={label("preview")}
                message={renderMessage(template, values, { color, winnerColor: 0xed4245 }, new Date("2027-03-06T18:00:00Z"))}
              />
        }
      />
      <SettingsSaveBar
        dirty={dirty}
        saving={save.isPending}
        onDiscard={() => setDrafts({})}
        onSave={() => save.mutate(Object.entries(drafts).map(([changed, draft]) => [
          changed as MessageType, changedMessageTemplate(changed as MessageType, language, draft!),
        ]))}
      />
    </div>
  )
}
