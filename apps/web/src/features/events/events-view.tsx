"use client"

import { EVENT_PRESETS, eventLinkIcon, readEventLinks, type EditionEventView } from "@osutourney/contracts/events"
import { Badge, Button, EmptyState, LoadingState, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionTimezone } from "@/hooks/use-edition-timezone"
import { formatInTimezone } from "@/lib/tournament-timezone"
import { deleteEvent, listEvents, updateEvent } from "./api"
import { EventFormDialog } from "./event-form-dialog"
import { EVENT_ICONS } from "./event-icons"
import "./events.css"

const STATUS_VARIANT = { scheduled: "default", done: "secondary", cancelled: "destructive" } as const

/** What the staff announces: showcases, seed reveals and anything else with a time. */
export function EventsView({ editionId, canModify }: { editionId: string; canModify: boolean }) {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const timeZone = useEditionTimezone(editionId)
  const queryKey = ["edition-events", editionId]
  // A refusal of Discord shows up a minute later.
  const events = useQuery({ queryKey, queryFn: () => listEvents(editionId), refetchInterval: 60_000 })
  const [editing, setEditing] = useState<EditionEventView | "new" | null>(null)
  const refresh = () => void qc.invalidateQueries({ queryKey })

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
      refresh()
    } catch (error) {
      notify.error(error)
    }
  }

  async function cancel(event: EditionEventView) {
    const ok = await feedback.confirm({
      title: t("dashboard:events.cancelConfirm", { title: event.title }), destructive: true,
    })
    if (ok) await run(() => updateEvent(editionId, event.id, { status: "cancelled" }))
  }

  async function remove(event: EditionEventView) {
    const ok = await feedback.confirm({
      title: t("dashboard:events.deleteConfirm", { title: event.title }), destructive: true,
    })
    if (ok) await run(() => deleteEvent(editionId, event.id))
  }

  const rows = events.data ?? []
  const announced = [...rows].sort((a, b) => b.id - a.id).find((row) => row.discordChannelId)
  function renderEvents() {
    if (events.isLoading) return <LoadingState />
    if (events.isError) {
      return (
        <EmptyState title={t("dashboard:list.loadFailed")}>
          <Button variant="outline" onClick={() => void events.refetch()}>{t("dashboard:list.retry")}</Button>
        </EmptyState>
      )
    }
    if (rows.length === 0) {
      return <EmptyState title={t("dashboard:events.empty")} description={t("dashboard:events.emptyHint")} />
    }
    return rows.map((event) => {
      const preset = EVENT_PRESETS[event.kind]
      const Icon = EVENT_ICONS[preset.icon]
      return (
        <Panel key={event.id}>
          <Panel.Body>
            <div className="event-row" data-accent={preset.color}>
              <span className="event-row__icon" aria-hidden><Icon size={18} /></span>
              <div className="event-row__body">
                <div className="event-row__title">
                  <Text>{event.title}</Text>
                  <Badge variant={STATUS_VARIANT[event.status]}>{t(`dashboard:events.status.${event.status}`)}</Badge>
                  {!event.published ? <Badge variant="outline">{t("dashboard:events.hidden")}</Badge> : null}
                </div>
                <Text muted>
                  {formatInTimezone(event.startsAt, timeZone, { dateStyle: "medium", timeStyle: "short" }, lng)}
                  {" · "}
                  {t(`dashboard:events.${event.audience}`)}
                </Text>
                {event.description ? <Text muted>{event.description}</Text> : null}
                <div className="event-row__links">
                  {readEventLinks(event.links).map((link) => {
                    const LinkIcon = EVENT_ICONS[link.icon ?? eventLinkIcon(link.url)]
                    return (
                      <a
                        key={link.url}
                        className="event-row__link"
                        data-accent={link.color ?? undefined}
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <LinkIcon size={14} />
                        {link.label || new URL(link.url).hostname}
                      </a>
                    )
                  })}
                </div>
                {event.discordError ? (
                  <Text muted>{t("dashboard:events.discordFailed", { error: event.discordError })}</Text>
                ) : null}
              </div>
              {canModify ? (
                <Toolbar>
                  <Button size="sm" variant="outline" onClick={() => setEditing(event)}>{t("dashboard:events.edit")}</Button>
                  {event.status === "scheduled" ? (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void run(() => updateEvent(editionId, event.id, { status: "done" }))}
                      >
                        {t("dashboard:events.markDone")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void cancel(event)}>
                        {t("dashboard:events.cancel")}
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => void remove(event)}>
                      {t("dashboard:events.delete")}
                    </Button>
                  )}
                </Toolbar>
              ) : null}
            </div>
          </Panel.Body>
        </Panel>
      )
    })
  }

  return (
    <EditionPageChrome
      title={t("dashboard:events.heading")}
      description={t("dashboard:events.description")}
      crumb={t("dashboard:events.heading")}
      actions={canModify ? <Button onClick={() => setEditing("new")}>{t("dashboard:events.create")}</Button> : undefined}
    >
      <Stack spacing="loose">
        {renderEvents()}
      </Stack>
      {editing ? (
        <EventFormDialog
          editionId={editionId}
          event={editing === "new" ? null : editing}
          timeZone={timeZone}
          lastTarget={{ channelId: announced?.discordChannelId ?? null, roleId: announced?.discordRoleId ?? null }}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh() }}
        />
      ) : null}
    </EditionPageChrome>
  )
}
