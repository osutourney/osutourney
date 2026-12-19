"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  IconButton,
  LoadingState,
  Stack,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { wrapSelection } from "@/lib/wrap-selection"
import {
  IconBold,
  IconCode,
  IconEyeOff,
  IconItalic,
  IconAt,
} from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import {
  announceScreeningResults,
  getScreeningAnnounceTemplate,
  type ScreeningAnnounceTemplate,
} from "@/features/dashboard/api"
import { listDiscordChannels } from "@/features/discord/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./announce-results-dialog.css"

type MentionOption = {
  player_id: number
  mention: string
  team_name: string | null
  label: string
}

function mentionOptionsFromTemplate(data: ScreeningAnnounceTemplate | undefined): MentionOption[] {
  if (!data) return []
  const rows = [...(data.appealable ?? []), ...(data.non_appealable ?? [])]
  return rows.map((row) => ({
    player_id: row.player_id,
    mention: row.mention,
    team_name: row.team_name,
    label: row.team_name ? `${row.team_name} · ${row.mention}` : row.mention,
  }))
}

/** Lightweight Discord-flavored preview (bold / italic / code / mentions). */
function DiscordPreview({ text }: { text: string }) {
  const nodes: ReactNode[] = []
  const pattern = /(<@!?\d+>)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(`[^`]+`)|(\|\|[^|]+\|\|)/g
  let last = 0
  let match: RegExpExecArray | null
  let key = 0
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) {
      nodes.push(<span key={key++}>{text.slice(last, match.index)}</span>)
    }
    const [full, mention, bold, italic, code, spoiler] = match
    if (mention) {
      nodes.push(
        <span key={key++} className="announce-discord-preview__mention">
          {mention}
        </span>,
      )
    } else if (bold) {
      nodes.push(<strong key={key++}>{bold.slice(2, -2)}</strong>)
    } else if (italic) {
      nodes.push(<em key={key++}>{italic.slice(1, -1)}</em>)
    } else if (code) {
      nodes.push(<code key={key++}>{code.slice(1, -1)}</code>)
    } else if (spoiler) {
      nodes.push(
        <span key={key++} className="announce-discord-preview__spoiler">
          {spoiler.slice(2, -2)}
        </span>,
      )
    } else {
      nodes.push(<span key={key++}>{full}</span>)
    }
    last = match.index + full.length
  }
  if (last < text.length) nodes.push(<span key={key++}>{text.slice(last)}</span>)
  return (
    <pre className="announce-discord-preview">
      {nodes.length > 0 ? nodes : text}
    </pre>
  )
}

export function AnnounceResultsDialog({
  editionId,
  guildId,
  open,
  onOpenChange,
}: {
  editionId: string
  guildId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [message, setMessage] = useState("")
  const [channelId, setChannelId] = useState<string | null>(null)
  const [mentionPick, setMentionPick] = useState<string | null>(null)

  const template = useQuery({
    queryKey: ["screening-announce-template", editionId],
    queryFn: () => getScreeningAnnounceTemplate(editionId),
    enabled: open,
  })
  const channels = useQuery({
    queryKey: ["discord-channels", guildId],
    queryFn: () => listDiscordChannels(guildId),
    enabled: open && Boolean(guildId),
  })

  useEffect(() => {
    if (!open || !template.data) return
    setMessage(String(template.data.preview ?? template.data.template ?? ""))
    setChannelId(template.data.default_channel_id ?? null)
    setMentionPick(null)
  }, [open, template.data])

  const channelOptions = useMemo(() => {
    const rows = (channels.data ?? []) as Array<{ id?: string; name?: string }>
    return rows
      .filter((row) => row.id)
      .map((row) => ({
        value: String(row.id),
        label: `#${row.name ?? row.id}`,
      }))
  }, [channels.data])

  const mentions = useMemo(() => mentionOptionsFromTemplate(template.data), [template.data])

  function applyWrap(before: string, after = before) {
    const el = textareaRef.current
    const start = el?.selectionStart ?? message.length
    const end = el?.selectionEnd ?? message.length
    const next = wrapSelection(message, start, end, before, after)
    setMessage(next.value)
    requestAnimationFrame(() => {
      const target = textareaRef.current
      if (!target) return
      target.focus()
      target.setSelectionRange(next.selectionStart, next.selectionEnd)
    })
  }

  function insertText(snippet: string) {
    const el = textareaRef.current
    const start = el?.selectionStart ?? message.length
    const end = el?.selectionEnd ?? message.length
    const next = `${message.slice(0, start)}${snippet}${message.slice(end)}`
    setMessage(next)
    requestAnimationFrame(() => {
      const target = textareaRef.current
      if (!target) return
      target.focus()
      const pos = start + snippet.length
      target.setSelectionRange(pos, pos)
    })
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const mod = event.metaKey || event.ctrlKey
    if (!mod) return
    const key = event.key.toLowerCase()
    if (key === "b") {
      event.preventDefault()
      applyWrap("**")
    } else if (key === "i") {
      event.preventDefault()
      applyWrap("*")
    }
  }

  async function confirmIfResend(): Promise<boolean> {
    if (!template.data?.sent_at) return true
    return feedback.confirm({
      title: t("dashboard:screenings.announceResendTitle"),
      description: t("dashboard:screenings.announceResendBody"),
      confirmLabel: t("dashboard:screenings.announceResendConfirm"),
    })
  }

  const sendBot = useMutation({
    mutationFn: async () => {
      if (!channelId) throw new Error(t("dashboard:screenings.announceChannelRequired"))
      const ok = await confirmIfResend()
      if (!ok) return null
      return announceScreeningResults(editionId, {
        message,
        channel_id: channelId,
        delivery: "bot",
        resend: Boolean(template.data?.sent_at),
      })
    },
    onSuccess: (result) => {
      if (result == null) return
      if (result.already_sent) {
        notify.info(t("dashboard:screenings.announceAlreadySent"))
        return
      }
      void qc.invalidateQueries({ queryKey: ["screening-announce-template", editionId] })
      notify.success(t("dashboard:screenings.resultsAnnounced"))
      onOpenChange(false)
    },
    onError: (error) => notify.error(error),
  })

  const copyManual = useMutation({
    mutationFn: async () => {
      const ok = await confirmIfResend()
      if (!ok) return null
      if (typeof navigator === "undefined" || !navigator.clipboard) {
        throw new Error(t("dashboard:referee.copyUnavailable"))
      }
      await navigator.clipboard.writeText(message)
      return announceScreeningResults(editionId, {
        message,
        delivery: "manual",
        resend: Boolean(template.data?.sent_at),
      })
    },
    onSuccess: (result) => {
      if (result == null) return
      if (result.already_sent) {
        notify.info(t("dashboard:screenings.announceAlreadySent"))
        return
      }
      void qc.invalidateQueries({ queryKey: ["screening-announce-template", editionId] })
      notify.success(t("dashboard:screenings.announceCopiedMarked"))
      onOpenChange(false)
    },
    onError: (error) => notify.error(error),
  })

  const busy = sendBot.isPending || copyManual.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="announce-results-dialog" size="lg">
        <DialogHeader>
          <DialogTitle>{t("dashboard:screenings.announceTemplateTitle")}</DialogTitle>
          <DialogDescription>{t("dashboard:screenings.announceTemplateHint")}</DialogDescription>
        </DialogHeader>

        {template.isLoading ? (
          <LoadingState />
        ) : (
          <Stack spacing="loose" className="announce-results-dialog__body">
            <FormField label={t("dashboard:screenings.announceChannel")}>
              <EntitySelect
                value={channelId}
                onValueChange={setChannelId}
                options={channelOptions}
                placeholder={t("dashboard:screenings.announceChannelPlaceholder")}
                disabled={busy || channels.isLoading}
              />
            </FormField>

            <FormField label={t("dashboard:screenings.announceEditor")}>
              <Toolbar className="announce-results-dialog__toolbar">
                <IconButton
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("dashboard:screenings.announceBold")}
                  onClick={() => applyWrap("**")}
                  disabled={busy}
                >
                  <IconBold aria-hidden />
                </IconButton>
                <IconButton
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("dashboard:screenings.announceItalic")}
                  onClick={() => applyWrap("*")}
                  disabled={busy}
                >
                  <IconItalic aria-hidden />
                </IconButton>
                <IconButton
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("dashboard:screenings.announceCode")}
                  onClick={() => applyWrap("`")}
                  disabled={busy}
                >
                  <IconCode aria-hidden />
                </IconButton>
                <IconButton
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("dashboard:screenings.announceSpoiler")}
                  onClick={() => applyWrap("||")}
                  disabled={busy}
                >
                  <IconEyeOff aria-hidden />
                </IconButton>
              </Toolbar>
              {mentions.length > 0 ? (
                <Toolbar className="announce-results-dialog__mentions">
                  <IconAt aria-hidden size={16} />
                  <EntitySelect
                    value={mentionPick}
                    onValueChange={(next) => {
                      setMentionPick(next)
                      const row = mentions.find((m) => String(m.player_id) === next)
                      if (row) insertText(row.mention)
                    }}
                    options={mentions.map((m) => ({
                      value: String(m.player_id),
                      label: m.label,
                    }))}
                    placeholder={t("dashboard:screenings.announceInsertMention")}
                    disabled={busy}
                    size="sm"
                  />
                </Toolbar>
              ) : null}
              <Textarea
                ref={textareaRef}
                rows={12}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={onKeyDown}
                disabled={busy}
                aria-label={t("dashboard:screenings.announceEditor")}
              />
            </FormField>

            <Stack spacing="tight">
              <Text style={{ fontWeight: 600 }}>{t("dashboard:screenings.announcePreview")}</Text>
              <DiscordPreview text={message} />
            </Stack>

            {template.data?.sent_at ? (
              <Text muted>
                {t("dashboard:screenings.announcePreviouslySent", {
                  at: template.data.sent_at,
                })}
              </Text>
            ) : null}
          </Stack>
        )}

        <Toolbar>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("dashboard:common.cancel")}
          </Button>
          <Button
            variant="outline"
            loading={copyManual.isPending}
            disabled={busy || !message.trim() || template.isLoading}
            onClick={() => copyManual.mutate()}
          >
            {t("dashboard:screenings.announceCopyMark")}
          </Button>
          <Button
            loading={sendBot.isPending}
            disabled={busy || !message.trim() || !channelId || template.isLoading}
            onClick={() => sendBot.mutate()}
          >
            {t("dashboard:screenings.announceSendBot")}
          </Button>
        </Toolbar>
      </DialogContent>
    </Dialog>
  )
}
