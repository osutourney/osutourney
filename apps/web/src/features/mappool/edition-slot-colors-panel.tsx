"use client"

import { Button, Stack, Toolbar } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { RefereeCollapse } from "@/components/referee-collapse"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { patchEdition } from "@/lib/dashboard-api"
import { readEditionSettings, resolveSlotColors } from "@/lib/edition-config"
import { SlotColorsEditor } from "@/components/slot-colors-editor"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

/** Editable slot palette for one edition, usable from mappools list and detail. */
export function EditionSlotColorsPanel({
  editionId,
  settings,
}: {
  editionId: string
  settings: unknown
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
    // Set once per edition, so it stays folded and out of the way of the pools.
    <RefereeCollapse title={t("dashboard:settings.slotColors")} hint={t("dashboard:mappools.slotColorsHint")}>
      <Stack spacing="tight">
        <SlotColorsEditor value={colors} onChange={setColors} />
        <Toolbar>
          <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>
            {t("dashboard:mappools.saveSlotColors")}
          </Button>
        </Toolbar>
      </Stack>
    </RefereeCollapse>
  )
}
