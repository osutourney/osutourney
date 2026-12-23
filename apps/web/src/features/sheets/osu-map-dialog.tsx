"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { type FormEvent, useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { lookupOsuBeatmap } from "@/features/mappool/api"
import { addWorkspaceOsuBeatmap } from "@/features/sheets/api"
import { nextSlot, parseOsuBeatmapId } from "@/lib/osu-beatmap"

/** Adds maps one after another by osu! link or id: independent sheets have no mappools. */
export function OsuMapDialog({
  open,
  onOpenChange,
  workspaceId,
  roundId,
  onWorkspaceChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  roundId: string
  onWorkspaceChange: (next: unknown) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [link, setLink] = useState("")
  const [slot, setSlot] = useState("NM1")
  const [saving, setSaving] = useState(false)

  async function add(event: FormEvent) {
    event.preventDefault()
    const id = parseOsuBeatmapId(link)
    if (!id) {
      notify.error(t("dashboard:sheets.osuMapInvalid"))
      return
    }
    setSaving(true)
    try {
      const map = await lookupOsuBeatmap(id)
      const cleanSlot = slot.trim().toUpperCase()
      onWorkspaceChange(
        await addWorkspaceOsuBeatmap(workspaceId, roundId, {
          osu_beatmap_id: id,
          slot: cleanSlot,
          title: map.title || undefined,
          artist: map.artist || undefined,
          difficulty: map.difficulty || undefined,
          cover: map.coverUrl || undefined,
          beatmapSetId: map.beatmapSetId ?? undefined,
        }),
      )
      notify.success(t("dashboard:sheets.osuMapAdded", { slot: cleanSlot, title: map.title ?? id }))
      setLink("")
      setSlot(nextSlot(cleanSlot))
    } catch (error) {
      notify.error(error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:sheets.roundAddMaps")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={(event) => void add(event)}>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:sheets.osuMapField")}
              description={t("dashboard:sheets.osuMapHint")}
            >
              <Input
                value={link}
                onChange={(event) => setLink(event.target.value)}
                placeholder="https://osu.ppy.sh/beatmapsets/…#osu/…"
              />
            </FormField>
            <FormField
              label={t("dashboard:sheets.slot")}
              description={t("dashboard:sheets.slotFieldHint")}
            >
              <Input value={slot} maxLength={32} onChange={(event) => setSlot(event.target.value)} />
            </FormField>
            <Toolbar>
              <Button type="submit" loading={saving} disabled={!link.trim() || !slot.trim()}>
                {t("dashboard:common.add")}
              </Button>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t("dashboard:sheets.osuMapDone")}
              </Button>
            </Toolbar>
          </Stack>
        </form>
      </DialogContent>
    </Dialog>
  )
}
