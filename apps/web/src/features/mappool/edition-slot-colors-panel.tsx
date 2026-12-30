"use client"

import { Button, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { patchEdition } from "@/lib/dashboard-api"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { SlotColorsEditor } from "@/features/settings/slot-colors-editor"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

/** Editable slot palette for one edition, usable from mappools list and detail. */
export function EditionSlotColorsPanel({
  editionId,
  settings,
  disabled,
}: {
  editionId: string
  settings: unknown
  disabled?: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [colors, setColors] = useState<Record<string, string>>({})

  useEffect(() => {
    setColors(resolveSlotColors(readEditionSettings(settings)))
  }, [settings])

  const save = useMutation({
    mutationFn: () => {
      const { appearance } = readStoredEditionSettings(settings)
      return patchEdition(editionId, {
        settings: patchedEditionSettings(settings, { appearance: { ...appearance, slotColors: colors } }),
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Panel variant="muted" tight>
      <Panel.Header>
        <Stack row wrap>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:settings.slotColors")}</Text>
          <Text muted>{t("dashboard:mappools.slotColorsHint")}</Text>
        </Stack>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="tight">
          <SlotColorsEditor value={colors} onChange={setColors} disabled={disabled} />
          {disabled ? (
            <Text muted>{t("dashboard:mappools.slotColorsLocked")}</Text>
          ) : (
            <Toolbar>
              <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>
                {t("dashboard:mappools.saveSlotColors")}
              </Button>
            </Toolbar>
          )}
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
