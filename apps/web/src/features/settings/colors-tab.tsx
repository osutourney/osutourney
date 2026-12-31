"use client"

import { THEME_COLOR_KEYS, type ThemeColorKey } from '@osutourney/contracts/branding';
import { HexColorField, IconButton, Stack, Text } from "@osutourney/ui"
import { IconRestore } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { getEditionPortal, patchEdition, patchEditionTheme } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings } from "@/lib/edition-config"
import { ScoreColorStopsEditor } from "@/components/score-color-stops-editor"
import { sameDraft, SettingsCard, SettingsSaveBar } from "@/features/settings/settings-card"
import { SlotColorsEditor } from "@/components/slot-colors-editor"
import { asRecord } from "@/lib/format-record"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { readTournamentSettings as readStoredTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"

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
    return readStoredTournamentSettings(tournament?.settings).colors ?? {}
  }, [tournament?.settings])
  const settings = edition.settings
  const stored = useMemo(() => readEditionSettings(settings).appearance, [settings])

  const [palette, setPalette] = useState<Record<string, string>>({})
  const [slotColors, setSlotColors] = useState(stored.slotColors)
  const [scoreStops, setScoreStops] = useState(stored.scoreColorStops)

  const paletteBase = useMemo(() => {
    const next: Record<string, string> = {}
    for (const key of PALETTE_KEYS) {
      const value = storedColors[key]
      if (typeof value === "string" && HEX.test(value)) next[key] = value.toLowerCase()
    }
    return next
  }, [storedColors])
  const resetPalette = useCallback(() => setPalette(paletteBase), [paletteBase])
  const resetAppearance = useCallback(() => {
    setSlotColors(stored.slotColors)
    setScoreStops(stored.scoreColorStops)
  }, [stored])

  useEffect(resetPalette, [resetPalette])
  useEffect(resetAppearance, [resetAppearance])

  const paletteDirty = Boolean(portal.data) && !sameDraft(palette, paletteBase)
  const appearanceDirty = !sameDraft(
    { slotColors, scoreStops },
    { slotColors: stored.slotColors, scoreStops: stored.scoreColorStops },
  )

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
        settings: patchedEditionSettings(settings, {
          appearance: {
            ...readStoredEditionSettings(settings).appearance,
            slotColors,
            scoreColorStops: scoreStops,
          },
        }),
      }),
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Stack>
      <SettingsCard level="optional" title={t("dashboard:settings.sectionPalette")}>
        <div className="settings-palette">
          {PALETTE_KEYS.map((key) => {
            const override = palette[key]
            const parent =
              typeof parentColors[key] === "string" && HEX.test(parentColors[key] as string)
                ? String(parentColors[key]).toLowerCase()
                : ""
            const display = override || parent
            const label = t(`dashboard:tournament.branding.color.${key}`)
            return (
              <div key={key} className="settings-palette__item">
                <span className="prop-field__label">{label}</span>
                <div className="settings-palette__swatch">
                  <HexColorField
                    value={display}
                    aria-label={label}
                    onChange={(color) => setPalette({ ...palette, [key]: color })}
                  />
                  <Text muted>{display || t("dashboard:settings.paletteDefault")}</Text>
                  {override ? (
                    <IconButton
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t("dashboard:settings.clearColorOverride")}
                      title={t("dashboard:settings.clearColorOverride")}
                      onClick={() => {
                        const next = { ...palette }
                        delete next[key]
                        setPalette(next)
                      }}
                    >
                      <IconRestore size={14} />
                    </IconButton>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </SettingsCard>

      <SettingsCard level="optional" title={t("dashboard:settings.slotColors")} description={t("dashboard:settings.slotColorsHint")}>
        <SlotColorsEditor value={slotColors} onChange={setSlotColors} showHint={false} />
      </SettingsCard>

      <SettingsCard level="advanced"
        title={t("dashboard:settings.scoreColors")}
        description={t("dashboard:settings.scoreColorsHint")}
        collapsible
        defaultOpen={false}
      >
        <ScoreColorStopsEditor value={scoreStops} onChange={setScoreStops} showHint={false} />
      </SettingsCard>

      <SettingsSaveBar
        dirty={paletteDirty || appearanceDirty}
        saving={savePalette.isPending || saveAppearance.isPending}
        onSave={() => {
          if (paletteDirty) savePalette.mutate()
          if (appearanceDirty) saveAppearance.mutate()
        }}
        onDiscard={() => {
          resetPalette()
          resetAppearance()
        }}
      />
    </Stack>
  )
}
