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
import { useNotify } from "@/components/notify/toast"
import { patchMatchMeta } from "@/features/competition/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./match-meta-dialog.css"

/** Stream / VOD links, event label, broadcast overrides and hidden flag of a match. */
export function MatchMetaDialog({
  match,
  open,
  onOpenChange,
  onSaved,
}: {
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
          <DialogTitle>{t("dashboard:matches.meta.title")}</DialogTitle>
          <DialogDescription>{t("dashboard:matches.meta.description")}</DialogDescription>
        </DialogHeader>
        {match ? (
          <MetaForm
            key={String(match.id)}
            match={match}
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

function MetaForm({ match, onSaved }: { match: Record<string, unknown>; onSaved: () => void }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const hiddenId = useId()
  const meta = readMatchMeta(match.result)
  const [streamUrl, setStreamUrl] = useState(meta.streamUrl ?? "")
  const [vodUrl, setVodUrl] = useState(meta.vodUrl ?? "")
  const [eventLabel, setEventLabel] = useState(meta.eventLabel ?? "")
  const [hidden, setHidden] = useState(Boolean(meta.hidden))
  const [broadcast, setBroadcast] = useState<BroadcastTemplatesDraft>(() =>
    broadcastDraftFrom(meta.broadcast ?? {}),
  )

  const save = useMutation({
    mutationFn: () =>
      patchMatchMeta(String(match.id), {
        streamUrl,
        vodUrl,
        eventLabel,
        hidden,
        broadcast: broadcastPatchFrom(broadcast) ?? null,
      }),
    onSuccess: () => {
      notify.success(t("dashboard:matches.meta.saved"))
      onSaved()
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Stack spacing="loose">
      <FormField label={t("dashboard:matches.meta.streamUrl")} description={t("dashboard:matches.meta.streamUrlHint")}>
        <Input value={streamUrl} onChange={(e) => setStreamUrl(e.target.value)} placeholder="https://twitch.tv/…" />
      </FormField>
      <FormField label={t("dashboard:matches.meta.vodUrl")} description={t("dashboard:matches.meta.vodUrlHint")}>
        <Input value={vodUrl} onChange={(e) => setVodUrl(e.target.value)} placeholder="https://youtube.com/…" />
      </FormField>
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

      <div className="match-meta__actions">
        <Button loading={save.isPending} onClick={() => save.mutate()}>
          {t("dashboard:matches.meta.save")}
        </Button>
      </div>
    </Stack>
  )
}
