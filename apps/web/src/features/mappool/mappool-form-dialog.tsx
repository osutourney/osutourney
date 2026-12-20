"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  PropGrid,
  PropSwitch,
  Segmented,
  Toolbar,
} from "@osutourney/ui"
import { IconCrown, IconPhoto, IconWand } from "@tabler/icons-react"
import { useEffect, useMemo, useState, type FormEvent } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useRequireDonor } from "@/features/billing/donor-feature-gate"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  createMappool,
  patchMappool,
  setMappoolVisibility,
  uploadMappoolCover,
} from "@/features/mappool/api"
import { poolMappackUrl } from "@/features/mappool/beatmap-card"
import { asRecord } from "@/lib/format-record"
import "./beatmap-form-dialog.css"

type MappoolFormValues = {
  name: string
  mappackUrl: string
  published: boolean
  coverMode: "auto" | "beatmap" | "custom"
  coverBeatmapId: string
}

const EMPTY: MappoolFormValues = {
  name: "",
  mappackUrl: "",
  published: false,
  coverMode: "auto",
  coverBeatmapId: "",
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

function beatmapCover(row: Record<string, unknown>): string {
  const meta = asRecord(row.metadata) ?? {}
  return String(meta.coverUrl ?? meta.cover_url ?? "").trim()
}

function valuesFromPool(pool: Record<string, unknown>): MappoolFormValues {
  const rules = asRecord(pool.rules) ?? {}
  const coverBeatmapId = rules.coverBeatmapId != null ? String(rules.coverBeatmapId) : ""
  const coverSource = String(rules.coverSource ?? "")
  const coverMode: MappoolFormValues["coverMode"] =
    coverSource === "custom" || (typeof rules.coverUrl === "string" && !coverBeatmapId)
      ? "custom"
      : coverBeatmapId
        ? "beatmap"
        : "auto"
  return {
    name: String(pool.name ?? ""),
    mappackUrl: poolMappackUrl(pool),
    published: pool.published === true || pool.visibility === "published",
    coverMode,
    coverBeatmapId,
  }
}

/** Create / edit a mappool in a dialog: name, mappack URL, cover (edit) and a publish switch. */
export function MappoolFormDialog({
  mode,
  open,
  onOpenChange,
  editionId,
  mappool,
  beatmaps = [],
  defaultName,
  donorActive = false,
  onSaved,
}: {
  mode: "create" | "edit"
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Required for create. */
  editionId?: string
  /** Required for edit. */
  mappool?: Record<string, unknown> | null
  /** Pool beatmaps used as cover choices (edit). */
  beatmaps?: Record<string, unknown>[]
  /** Suggested name for create. */
  defaultName?: string
  /** Custom cover upload requires an active guild donation. */
  donorActive?: boolean
  onSaved?: (pool: Record<string, unknown>) => void | Promise<void>
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const requireDonor = useRequireDonor()
  const [values, setValues] = useState<MappoolFormValues>(EMPTY)
  const [errors, setErrors] = useState<{ name?: string; mappackUrl?: string }>({})
  const [saving, setSaving] = useState(false)
  const [customFile, setCustomFile] = useState<File | null>(null)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setCustomFile(null)
    setValues(
      mode === "edit" && mappool
        ? valuesFromPool(mappool)
        : { ...EMPTY, name: defaultName ?? "" },
    )
  }, [open, mode, mappool, defaultName])

  const patch = (next: Partial<MappoolFormValues>) =>
    setValues((prev) => ({ ...prev, ...next }))

  const coverOptions = useMemo(
    () =>
      beatmaps
        .map((row) => {
          const cover = beatmapCover(row)
          if (!cover) return null
          const id = String(row.id ?? "")
          const slot = String(row.slot ?? "")
          const title = String(row.title ?? id)
          return { value: id, label: slot ? `${slot} · ${title}` : title, cover }
        })
        .filter((row): row is { value: string; label: string; cover: string } => Boolean(row)),
    [beatmaps],
  )

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const name = values.name.trim()
    const mappackUrl = values.mappackUrl.trim()
    const nextErrors: typeof errors = {}
    if (!name) nextErrors.name = t("dashboard:mappools.nameRequired")
    if (mappackUrl && !isHttpUrl(mappackUrl)) {
      nextErrors.mappackUrl = t("dashboard:mappools.urlInvalid")
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setSaving(true)
    try {
      const rules: Record<string, unknown> = {
        ...(mode === "edit" ? (asRecord(mappool?.rules) ?? {}) : {}),
      }
      if (mappackUrl) rules.mappackUrl = mappackUrl
      else delete rules.mappackUrl

      if (values.coverMode === "auto") {
        delete rules.coverUrl
        delete rules.coverBeatmapId
        delete rules.coverSource
      } else if (values.coverMode === "beatmap") {
        const picked = coverOptions.find((option) => option.value === values.coverBeatmapId)
        if (picked) {
          rules.coverUrl = picked.cover
          rules.coverBeatmapId = Number(picked.value)
          rules.coverSource = "beatmap"
        }
      }

      let saved: Record<string, unknown>
      if (mode === "create") {
        if (!editionId) return
        saved = await createMappool({ edition_id: Number(editionId), name, rules })
        if (values.published && saved.id != null) {
          await setMappoolVisibility(String(saved.id), true)
        }
        notify.success(t("dashboard:mappools.mappoolCreated"))
      } else {
        if (!mappool?.id) return
        const id = String(mappool.id)
        saved = await patchMappool(id, { name, rules })
        if (values.coverMode === "custom" && customFile) {
          const uploaded = await uploadMappoolCover(id, customFile)
          saved = uploaded.mappool
        }
        const wasPublished = mappool.published === true || mappool.visibility === "published"
        if (values.published !== wasPublished) await setMappoolVisibility(id, values.published)
        notify.success(t("dashboard:mappools.mappoolSaved"))
      }
      onOpenChange(false)
      await onSaved?.(saved)
    } catch (e) {
      notify.error(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "create"
              ? t("dashboard:mappools.createMappool")
              : t("dashboard:mappools.editMappool")}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? t("dashboard:mappools.createHint")
              : t("dashboard:mappools.editHint")}
          </DialogDescription>
        </DialogHeader>
        <form noValidate className="mappool-form" onSubmit={(e) => void submit(e)}>
          <PropGrid columns={1}>
            <FormField label={t("dashboard:mappools.fieldName")} invalid={Boolean(errors.name)}>
              <Input
                id="mappool-form-name"
                aria-label={t("dashboard:mappools.fieldName")}
                value={values.name}
                autoFocus
                aria-invalid={Boolean(errors.name)}
                placeholder={t("dashboard:mappools.fieldNamePlaceholder")}
                onChange={(e) => patch({ name: e.target.value })}
              />
              {errors.name ? <FieldError>{errors.name}</FieldError> : null}
            </FormField>
            <FormField
              label={t("dashboard:mappools.fieldMappackUrl")}
              description={t("dashboard:mappools.fieldMappackHint")}
              invalid={Boolean(errors.mappackUrl)}
            >
              <Input
                id="mappool-form-mappack"
                aria-label={t("dashboard:mappools.fieldMappackUrl")}
                type="url"
                inputMode="url"
                value={values.mappackUrl}
                placeholder="https://"
                aria-invalid={Boolean(errors.mappackUrl)}
                onChange={(e) => patch({ mappackUrl: e.target.value })}
              />
              {errors.mappackUrl ? <FieldError>{errors.mappackUrl}</FieldError> : null}
            </FormField>
            {mode === "edit" ? (
              <FormField
                label={t("dashboard:mappools.fieldCover")}
                description={t("dashboard:mappools.fieldCoverHint")}
                optionsHelp={[
                  {
                    label: t("dashboard:mappools.coverAuto"),
                    description: t("dashboard:mappools.coverModeHelp.auto"),
                  },
                  {
                    label: t("dashboard:mappools.coverFromBeatmap"),
                    description: t("dashboard:mappools.coverModeHelp.beatmap"),
                  },
                  {
                    label: `${t("dashboard:mappools.coverCustom")} · ${t("dashboard:billing.premiumBadge")}`,
                    description: t("dashboard:mappools.coverModeHelp.custom"),
                  },
                ]}
              >
                <Segmented
                  aria-label={t("dashboard:mappools.fieldCover")}
                  value={values.coverMode}
                  onValueChange={(next) => {
                    if (next === "custom" && !donorActive) {
                      requireDonor(() => patch({ coverMode: "custom" }))
                      return
                    }
                    patch({ coverMode: next })
                  }}
                  options={[
                    { value: "auto", label: t("dashboard:mappools.coverAuto"), icon: <IconWand size={16} /> },
                    {
                      value: "beatmap",
                      label: t("dashboard:mappools.coverFromBeatmapShort"),
                      icon: <IconPhoto size={16} />,
                    },
                    {
                      value: "custom",
                      label: t("dashboard:mappools.coverCustomShort"),
                      icon: <IconCrown size={16} />,
                    },
                  ]}
                />
                {values.coverMode === "beatmap" ? (
                  <EntitySelect
                    value={values.coverBeatmapId || null}
                    onValueChange={(next) => patch({ coverBeatmapId: next ?? "" })}
                    placeholder={t("dashboard:mappools.coverPickBeatmap")}
                    options={coverOptions.map(({ value, label }) => ({ value, label }))}
                  />
                ) : null}
                {values.coverMode === "custom" ? (
                  <Input
                    type="file"
                    accept="image/*"
                    aria-label={t("dashboard:mappools.coverCustom")}
                    onChange={(event) => setCustomFile(event.target.files?.[0] ?? null)}
                  />
                ) : null}
              </FormField>
            ) : null}
            <PropSwitch
              label={t("dashboard:mappools.fieldPublished")}
              hint={t("dashboard:mappools.fieldPublishedHint")}
              checked={values.published}
              onCheckedChange={(published) => patch({ published })}
            />
          </PropGrid>
          <Toolbar className="mappool-form__actions">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              {t("dashboard:common.cancel")}
            </Button>
            <Button type="submit" loading={saving}>
              {saving
                ? t("dashboard:common.loading")
                : mode === "create"
                  ? t("dashboard:common.create")
                  : t("dashboard:common.save")}
            </Button>
          </Toolbar>
        </form>
      </DialogContent>
    </Dialog>
  )
}
