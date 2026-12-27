"use client"

import {
  Button,
  Stack,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useEffect, useMemo, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"

export type SheetMetaVisibility = "private" | "team" | "staff"

export type SheetMetaDraft = {
  notes: string
  captainNotes: string
  tags: string
  visibility: SheetMetaVisibility
}

const VISIBILITY_OPTIONS: SheetMetaVisibility[] = ["private", "team", "staff"]

function readMetaString(meta: Record<string, unknown>, key: string): string {
  const v = meta[key]
  return typeof v === "string" ? v : ""
}

function readTags(meta: Record<string, unknown>): string {
  const v = meta.tags
  if (Array.isArray(v)) return v.map((t) => String(t)).filter(Boolean).join(", ")
  if (typeof v === "string") return v
  return ""
}

function readVisibility(meta: Record<string, unknown>): SheetMetaVisibility {
  const v = meta.visibility
  if (v === "team" || v === "staff" || v === "private") return v
  return "team"
}

export function metaDraftFromRecord(meta: unknown): {
  draft: SheetMetaDraft
  raw: Record<string, unknown>
} {
  const raw = meta && typeof meta === "object" && !Array.isArray(meta)
    ? { ...(meta as Record<string, unknown>) }
    : {}
  return {
    raw,
    draft: {
      notes: readMetaString(raw, "notes"),
      captainNotes: readMetaString(raw, "captainNotes"),
      tags: readTags(raw),
      visibility: readVisibility(raw),
    },
  }
}

export function mergeMetaForSave(
  raw: Record<string, unknown>,
  draft: SheetMetaDraft,
): Record<string, unknown> {
  const tags = draft.tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
  return {
    ...raw,
    notes: draft.notes,
    captainNotes: draft.captainNotes,
    tags,
    visibility: draft.visibility,
  }
}

export function SheetMetaEditor({
  meta,
  saving,
  onSave,
}: {
  meta: unknown
  saving?: boolean
  onSave: (value: Record<string, unknown>) => void
}) {
  const { t } = useSiteI18n()
  const parsed = useMemo(() => metaDraftFromRecord(meta), [meta])
  const [draft, setDraft] = useState(parsed.draft)

  useEffect(() => {
    setDraft(metaDraftFromRecord(meta).draft)
  }, [meta])

  const visibilityLabel = (v: SheetMetaVisibility) => {
    if (v === "private") return t("dashboard:sheets.visibilityPrivate")
    if (v === "staff") return t("dashboard:sheets.visibilityStaff")
    return t("dashboard:sheets.visibilityTeam")
  }

  return (
    <Stack spacing="loose">
      <FormField label={t("dashboard:sheets.notes")} description={t("dashboard:sheets.notesHint")}>
        <Textarea
          value={draft.notes}
          onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
          rows={4}
        />
      </FormField>
      <FormField
        label={t("dashboard:sheets.captain")}
        description={t("dashboard:sheets.captainHint")}
      >
        <Textarea
          value={draft.captainNotes}
          onChange={(e) => setDraft((d) => ({ ...d, captainNotes: e.target.value }))}
          rows={4}
        />
      </FormField>
      <FormField label={t("dashboard:sheets.tags")} description={t("dashboard:sheets.tagsHint")}>
        <Textarea
          value={draft.tags}
          onChange={(e) => setDraft((d) => ({ ...d, tags: e.target.value }))}
          rows={2}
        />
      </FormField>
      <FormField
        label={t("dashboard:sheets.visibility")}
        description={t("dashboard:sheets.visibilityHint")}
        optionsHelp={VISIBILITY_OPTIONS.map((v) => ({
          label: visibilityLabel(v),
          description: t(`dashboard:sheets.visibilityHelp.${v}`),
        }))}
      >
        <EntitySelect
          value={draft.visibility}
          onValueChange={(v) => {
            if (v === "private" || v === "team" || v === "staff") {
              setDraft((d) => ({ ...d, visibility: v }))
            }
          }}
          options={VISIBILITY_OPTIONS.map((v) => ({ value: v, label: visibilityLabel(v) }))}
        />
      </FormField>
      <Toolbar>
        <Button
          disabled={saving}
          onClick={() => onSave(mergeMetaForSave(parsed.raw, draft))}
        >
          {t("dashboard:sheets.saveMeta")}
        </Button>
      </Toolbar>
    </Stack>
  )
}