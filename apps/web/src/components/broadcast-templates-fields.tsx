"use client"

import { Stack, Text, Textarea } from "@osutourney/ui"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import type { BroadcastTemplates } from '@osutourney/contracts/broadcast-templates';

export type BroadcastTemplatesDraft = {
  streamTitle: string
  announcement: string
  startingSoon: string
}

export const EMPTY_BROADCAST_TEMPLATES: BroadcastTemplatesDraft = {
  streamTitle: "",
  announcement: "",
  startingSoon: "",
}

export function broadcastDraftFrom(value: unknown): BroadcastTemplatesDraft {
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const nested =
    raw.broadcast && typeof raw.broadcast === "object" && !Array.isArray(raw.broadcast)
      ? (raw.broadcast as Record<string, unknown>)
      : raw
  return {
    streamTitle: typeof nested.streamTitle === "string" ? nested.streamTitle : "",
    announcement: typeof nested.announcement === "string" ? nested.announcement : "",
    startingSoon: typeof nested.startingSoon === "string" ? nested.startingSoon : "",
  }
}

/** Omits empty fields so callers can store `undefined` / inherit. */
export function broadcastPatchFrom(draft: BroadcastTemplatesDraft): BroadcastTemplates | undefined {
  const out: BroadcastTemplates = {}
  if (draft.streamTitle.trim()) out.streamTitle = draft.streamTitle.trim()
  if (draft.announcement.trim()) out.announcement = draft.announcement.trim()
  if (draft.startingSoon.trim()) out.startingSoon = draft.startingSoon.trim()
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * Editable stream / Discord paste templates. Empty field = inherit parent
 * (edition default / built-in Spodai text).
 */
export function BroadcastTemplatesFields({
  value,
  onChange,
  inheritHint = false,
}: {
  value: BroadcastTemplatesDraft
  onChange: (next: BroadcastTemplatesDraft) => void
  /** Round / match: empty means inherit the level above. */
  inheritHint?: boolean
}) {
  const { t } = useSiteI18n()
  const patch = (partial: Partial<BroadcastTemplatesDraft>) => onChange({ ...value, ...partial })
  const emptyHint = inheritHint
    ? t("dashboard:broadcastTemplates.inheritHint")
    : t("dashboard:broadcastTemplates.defaultHint")

  return (
    <Stack spacing="tight">
      <Text muted>{t("dashboard:broadcastTemplates.tokensHint")}</Text>
      <FormField
        label={t("dashboard:broadcastTemplates.streamTitle")}
        description={emptyHint}
      >
        <Textarea
          rows={3}
          value={value.streamTitle}
          onChange={(e) => patch({ streamTitle: e.target.value })}
          placeholder={t("dashboard:broadcastTemplates.streamTitlePlaceholder")}
        />
      </FormField>
      <FormField
        label={t("dashboard:broadcastTemplates.announcement")}
        description={emptyHint}
      >
        <Textarea
          rows={4}
          value={value.announcement}
          onChange={(e) => patch({ announcement: e.target.value })}
          placeholder={t("dashboard:broadcastTemplates.announcementPlaceholder")}
        />
      </FormField>
      <FormField
        label={t("dashboard:broadcastTemplates.startingSoon")}
        description={emptyHint}
      >
        <Textarea
          rows={2}
          value={value.startingSoon}
          onChange={(e) => patch({ startingSoon: e.target.value })}
          placeholder={t("dashboard:broadcastTemplates.startingSoonPlaceholder")}
        />
      </FormField>
    </Stack>
  )
}
