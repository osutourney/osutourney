"use client"

import {
  createEventSchema, eventKindSchema, readEventLinks,
  type EditionEventView, type EventAudience, type EventKind, type EventLink,
} from "@osutourney/contracts/events"
import {
  Button, ChipToggles, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, PropGrid,
  PropSwitch, Segmented, Textarea, Toolbar,
} from "@osutourney/ui"
import { useState, type FormEvent } from "react"
import { DateTimeField } from "@/components/datetime-range-field"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { fromTimezoneInputValue, toTimezoneInputValue } from "@/lib/tournament-timezone"
import { createEvent, updateEvent } from "./api"
import { EventLinksField } from "./event-links-field"
import { EventDiscordFields } from "./event-discord-fields"

/** Creates or edits an event. Times are written on the tournament's clock. */
export function EventFormDialog({
  editionId,
  event,
  timeZone,
  lastTarget,
  onClose,
  onSaved,
}: {
  editionId: string
  /** Null: a new one. */
  event: EditionEventView | null
  timeZone: string
  /** Where the last announced event went: a new one starts there. */
  lastTarget: { channelId: string | null; roleId: string | null }
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [kind, setKind] = useState<EventKind>(event?.kind ?? "custom")
  const [title, setTitle] = useState(event?.title ?? "")
  const [description, setDescription] = useState(event?.description ?? "")
  const [startsAt, setStartsAt] = useState(toTimezoneInputValue(event?.startsAt, timeZone))
  const [endsAt, setEndsAt] = useState(toTimezoneInputValue(event?.endsAt, timeZone))
  const [audience, setAudience] = useState<EventAudience>(event?.audience ?? "followers")
  const [published, setPublished] = useState(event?.published ?? true)
  const [links, setLinks] = useState<EventLink[]>(() => readEventLinks(event?.links))
  const [channelId, setChannelId] = useState(event ? event.discordChannelId : lastTarget.channelId)
  const [roleId, setRoleId] = useState(event ? event.discordRoleId : lastTarget.roleId)
  const [busy, setBusy] = useState(false)
  const presetTitle = (value: EventKind) => (value === "custom" ? "" : t(`dashboard:events.kinds.${value}`))

  function pickKind(next: EventKind) {
    // A title the staff wrote stays.
    if (!title.trim() || title === presetTitle(kind)) setTitle(presetTitle(next))
    setKind(next)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    const parsed = createEventSchema.safeParse({
      kind,
      title,
      description,
      startsAt: fromTimezoneInputValue(startsAt, timeZone) ?? undefined,
      endsAt: fromTimezoneInputValue(endsAt, timeZone),
      audience,
      published,
      links: links.filter((link) => link.url.trim()),
      discordChannelId: channelId,
      discordRoleId: channelId ? roleId : null,
    })
    // `z.coerce.date` turns an empty end into 1970, so an unset one stays null.
    if (!parsed.success || !startsAt) {
      notify.error(t("dashboard:events.invalid"))
      return
    }
    const body = { ...parsed.data, endsAt: endsAt ? parsed.data.endsAt : null }
    setBusy(true)
    try {
      if (event) {
        // Moving a cancelled or finished event brings it back.
        const moved = new Date(event.startsAt).getTime() !== body.startsAt.getTime()
        await updateEvent(editionId, event.id, moved ? { ...body, status: "scheduled" } : body)
      } else {
        await createEvent(editionId, body)
      }
      notify.success(t("dashboard:events.saved"))
      onSaved()
    } catch (error) {
      notify.error(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t(event ? "dashboard:events.edit" : "dashboard:events.create")}</DialogTitle>
          <DialogDescription>{t("dashboard:events.timezoneHint", { zone: timeZone })}</DialogDescription>
        </DialogHeader>
        <form className="event-form" onSubmit={(e) => void save(e)}>
          <ChipToggles
            aria-label={t("dashboard:events.preset")}
            value={[kind]}
            onValueChange={(next) => {
              const picked = next.find((value) => value !== kind)
              if (picked) pickKind(picked)
            }}
            options={eventKindSchema.options.map((value) => ({
              value, label: t(`dashboard:events.kinds.${value}`),
            }))}
          />
          <FormField label={t("dashboard:events.title")}>
            <Input value={title} maxLength={100} required onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          <FormField label={t("dashboard:events.details")}>
            <Textarea value={description} maxLength={900} rows={3} onChange={(e) => setDescription(e.target.value)} />
          </FormField>
          <PropGrid columns={2}>
            <DateTimeField label={t("dashboard:events.startsAt")} value={startsAt} onChange={setStartsAt} />
            <DateTimeField label={t("dashboard:events.endsAt")} value={endsAt} onChange={setEndsAt} />
          </PropGrid>
          <FormField label={t("dashboard:events.audience")} description={t(`dashboard:events.audienceHint.${audience}`)}>
            <Segmented<EventAudience>
              aria-label={t("dashboard:events.audience")}
              value={audience}
              onValueChange={setAudience}
              options={[
                { value: "followers", label: t("dashboard:events.followers") },
                { value: "participants", label: t("dashboard:events.participants") },
              ]}
            />
          </FormField>
          <EventLinksField value={links} onChange={setLinks} />
          <EventDiscordFields
            editionId={editionId}
            channelId={channelId}
            roleId={roleId}
            onChannel={setChannelId}
            onRole={setRoleId}
          />
          <PropSwitch
            label={t("dashboard:events.published")}
            hint={t("dashboard:events.publishedHint")}
            checked={published}
            onCheckedChange={setPublished}
          />
          <Toolbar>
            <Button type="button" variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
            <Button type="submit" loading={busy}>{t("common.save")}</Button>
          </Toolbar>
        </form>
      </DialogContent>
    </Dialog>
  )
}

