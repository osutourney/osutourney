"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Switch,
  Text,
} from "@osutourney/ui"
import { readMatchMeta } from '@osutourney/contracts/match-meta';
import { useMutation } from "@tanstack/react-query"
import { useId, useState } from "react"
import {
  BroadcastTemplatesFields,
  broadcastDraftFrom,
  broadcastPatchFrom,
  type BroadcastTemplatesDraft,
} from "@/components/broadcast-templates-fields"
import { FormField } from "@/components/form-field"
import { cleanLinks, LinkListField } from "@/components/link-list-field"
import { useNotify } from "@/components/notify/toast"
import { patchMatchMeta, setMatchLinks } from "@/features/competition/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./match-meta-dialog.css"

/** Stream / VOD links, event label, broadcast overrides and hidden flag of a match. */
export function MatchMetaDialog({
  match,
  open,
  onOpenChange,
  onSaved,
  linksOnly = false,
}: {
  /** For streamers, who change the links and nothing else. */
  linksOnly?: boolean
  match: Record<string, unknown> | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const { t } = useSiteI18n()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t(linksOnly ? "dashboard:matches.meta.links" : "dashboard:matches.meta.title")}</DialogTitle>
          <DialogDescription>{t("dashboard:matches.meta.description")}</DialogDescription>
        </DialogHeader>
        {match ? (
          <MetaForm
            key={String(match.id)}
            match={match}
            linksOnly={linksOnly}
            onSaved={() => {
              onSaved()
              onOpenChange(false)
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function MetaForm({
  match,
  linksOnly,
  onSaved,
}: {
  match: Record<string, unknown>
  linksOnly: boolean
  onSaved: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const hiddenId = useId()
  const meta = readMatchMeta(match.result)
  const [streamUrls, setStreamUrls] = useState(meta.streamUrls ?? [])
  const [vodUrls, setVodUrls] = useState(meta.vodUrls ?? [])
  const [eventLabel, setEventLabel] = useState(meta.eventLabel ?? "")
  const [hidden, setHidden] = useState(Boolean(meta.hidden))
  const [broadcast, setBroadcast] = useState<BroadcastTemplatesDraft>(() =>
    broadcastDraftFrom(meta.broadcast ?? {}),
  )

  const save = useMutation({
    mutationFn: () => {
      const links = { streamUrls: cleanLinks(streamUrls), vodUrls: cleanLinks(vodUrls) }
      if (linksOnly) return setMatchLinks(String(match.id), links)
      return patchMatchMeta(String(match.id), {
        ...links,
        eventLabel,
        hidden,
        broadcast: broadcastPatchFrom(broadcast) ?? null,
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:matches.meta.saved"))
      onSaved()
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Stack spacing="loose">
      <LinkListField
        label={t("dashboard:matches.meta.streamUrl")}
        description={t("dashboard:matches.meta.streamUrlHint")}
        placeholder="https://twitch.tv/…"
        currentLabel={t("dashboard:matches.meta.currentStream")}
        value={streamUrls}
        onChange={setStreamUrls}
      />
      <LinkListField
        label={t("dashboard:matches.meta.vodUrl")}
        description={t("dashboard:matches.meta.vodUrlHint")}
        placeholder="https://youtube.com/…"
        value={vodUrls}
        onChange={setVodUrls}
      />
      {linksOnly ? null : (
      <>
      <FormField
        label={t("dashboard:matches.meta.eventLabel")}
        description={t("dashboard:matches.meta.eventLabelHint")}
      >
        <Input
          value={eventLabel}
          maxLength={64}
          onChange={(e) => setEventLabel(e.target.value)}
          placeholder={t("dashboard:matches.meta.eventPlaceholder")}
        />
      </FormField>
      <div className="match-meta__switch">
        <Switch id={hiddenId} checked={hidden} onCheckedChange={setHidden} />
        <label htmlFor={hiddenId}>{t("dashboard:matches.meta.hidden")}</label>
      </div>

      <Stack spacing="tight">
        <Text style={{ fontWeight: 600 }}>{t("dashboard:broadcastTemplates.matchOverride")}</Text>
        <Text muted>{t("dashboard:broadcastTemplates.matchOverrideHint")}</Text>
        <BroadcastTemplatesFields value={broadcast} onChange={setBroadcast} inheritHint />
      </Stack>
      </>
      )}

      <div className="match-meta__actions">
        <Button loading={save.isPending} onClick={() => save.mutate()}>
          {t("dashboard:matches.meta.save")}
        </Button>
      </div>
    </Stack>
  )
}
