"use client"

import { THEME_COLOR_KEYS, type ThemeColorKey } from "@osutourney/contracts"
import { Button, HexColorField, Stack, Text } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { getEditionPortal, patchEdition, patchEditionTheme } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings } from "@/features/settings/config"
import { ScoreColorStopsEditor } from "@/features/settings/score-color-stops-editor"
import { SettingsActions, SettingsCard } from "@/features/settings/settings-card"
import { SlotColorsEditor } from "@/features/settings/slot-colors-editor"
import { asRecord } from "@/lib/format-record"

type Row = Record<string, unknown>

/** The ten palette colors shown in the wireframe (the rest stay in the tournament branding panel). */
const PALETTE_KEYS: ThemeColorKey[] = THEME_COLOR_KEYS.filter((key) =>
  ["primary", "secondary", "accent", "background", "text", "surface", "muted", "border", "link", "sidebar"].includes(key),
)
const HEX = /^#[0-9a-f]{6}$/i

/** Settings → Colors: edition theme palette, slot colors and score gradients. */
export function ColorsTab({
  edition,
  editionId,
  tournament,
}: {
  edition: Row
  editionId: string
  /** @deprecated Slot/score colors stay editable after draft (presentation only). */
  isDraft?: boolean
  tournament?: Row | null
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()

  const portal = useQuery({ queryKey: ["edition-portal", editionId], queryFn: () => getEditionPortal(editionId) })
  const theme = useMemo(() => asRecord(portal.data?.theme) ?? {}, [portal.data])
  const storedColors = useMemo(() => asRecord(theme.colors) ?? {}, [theme])
  const parentColors = useMemo(() => {
    const settings = asRecord(tournament?.settings) ?? {}
    return asRecord(settings.colors) ?? {}
  }, [tournament?.settings])
  const settings = edition.settings
  const stored = useMemo(() => readEditionSettings(settings).appearance, [settings])

  const [palette, setPalette] = useState<Record<string, string>>({})
  const [slotColors, setSlotColors] = useState(stored.slotColors)
  const [scoreStops, setScoreStops] = useState(stored.scoreColorStops)

  const resetPalette = useCallback(() => {
    const next: Record<string, string> = {}
    for (const key of PALETTE_KEYS) {
      const value = storedColors[key]
      if (typeof value === "string" && HEX.test(value)) next[key] = value.toLowerCase()
    }
    setPalette(next)
  }, [storedColors])
  const resetAppearance = useCallback(() => {
    setSlotColors(stored.slotColors)
    setScoreStops(stored.scoreColorStops)
  }, [stored])

  useEffect(resetPalette, [resetPalette])
  useEffect(resetAppearance, [resetAppearance])

  const savePalette = useMutation({
    mutationFn: () => {
      const colors = { ...storedColors } as Record<string, unknown>
      for (const key of PALETTE_KEYS) {
        if (palette[key]) colors[key] = palette[key]
        else delete colors[key]
      }
      return patchEditionTheme(editionId, { ...theme, colors })
    },
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      void qc.invalidateQueries({ queryKey: ["edition-portal", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  const saveAppearance = useMutation({
    mutationFn: () =>
      patchEdition(editionId, {
        settings: {
          ...(asRecord(settings) ?? {}),
          appearance: {
            ...(asRecord(asRecord(settings)?.appearance) ?? {}),
            slotColors,
            scoreColorStops: scoreStops,
          },
        },
      }),
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Stack spacing="loose">
      <SettingsCard>
        <div className="settings-palette">
          {PALETTE_KEYS.map((key) => {
            const override = palette[key]
            const parent =
              typeof parentColors[key] === "string" && HEX.test(parentColors[key] as string)
                ? String(parentColors[key]).toLowerCase()
                : ""
            const display = override || parent
            return (
              <div key={key} className="settings-palette__item">
                <Text muted>{t(`dashboard:tournament.branding.color.${key}`)}</Text>
                <div className="settings-slot-chip">
                  <HexColorField
                    value={display}
                    aria-label={t(`dashboard:tournament.branding.color.${key}`)}
                    onChange={(color) => setPalette({ ...palette, [key]: color })}
                  />
                  <Text>{display || t("dashboard:settings.paletteDefault")}</Text>
                  {override ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const next = { ...palette }
                        delete next[key]
                        setPalette(next)
                      }}
                    >
                      {t("dashboard:settings.clearColorOverride")}
                    </Button>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
        <SettingsActions
          saving={savePalette.isPending}
          disabled={!portal.data}
          onSave={() => savePalette.mutate()}
          onClear={resetPalette}
        />
      </SettingsCard>

      <SettingsCard>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:settings.slotColors")}</Text>
        <SlotColorsEditor value={slotColors} onChange={setSlotColors} />
        <ScoreColorStopsEditor value={scoreStops} onChange={setScoreStops} />
        <SettingsActions
          saving={saveAppearance.isPending}
          onSave={() => saveAppearance.mutate()}
          onClear={resetAppearance}
        />
      </SettingsCard>
    </Stack>
  )
}
