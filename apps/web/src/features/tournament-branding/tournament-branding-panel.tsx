"use client"

import {
  BRAND_ASSET_KINDS,
  pickTournamentBrandAssets,
  type ThemeColorKey,
} from '@osutourney/contracts/branding';
import { siteFontSchema } from '@osutourney/contracts/site-theme';
import {
  Button,
  Field,
  FieldLabel,
  Input,
  Panel,
  Segmented,
  Stack,
  Text,
  Toolbar, HexColorField } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import {
  clearTournamentAsset,
  patchTournamentTheme,
  uploadTournamentAsset,
  type TournamentBrandAsset,
} from "@/lib/dashboard-api"
import { THEME_PRESETS } from "./theme-color-presets"
import {
  COLOR_GROUPS,
  draftFromTournament,
  emptyColors,
  hasErrors,
  patchFromDraft,
  validateDraft,
  type BrandingDraft,
} from "./branding-draft"
import { BrandingPreview } from "./branding-preview"
import "./tournament-branding-panel.css"
import { readTournamentSettings as readStoredTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"

type T = (key: string, vars?: Record<string, string | number>) => string

const ASSET_KINDS: TournamentBrandAsset[] = [...BRAND_ASSET_KINDS, "background"]
const FALLBACK_SWATCH = "#3e9ad6"

function swatchValue(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : FALLBACK_SWATCH
}

export function TournamentBrandingPanel({
  tournamentId,
  tournament,
  t,
}: {
  tournamentId: string
  tournament: Record<string, unknown> | undefined
  t: T
}) {
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const assets = pickTournamentBrandAssets(tournament ?? {})
  const settings = readStoredTournamentSettings(tournament?.settings)
  const background = typeof settings.background === "string" ? settings.background : null
  const assetUrls: Record<TournamentBrandAsset, string | null> = { ...assets, background }
  const [draft, setDraft] = useState<BrandingDraft>(() => draftFromTournament(tournament))
  const fileInputs = useRef<Partial<Record<TournamentBrandAsset, HTMLInputElement | null>>>({})
  useEffect(() => {
    setDraft(draftFromTournament(tournament))
  }, [tournament])

  function refresh() {
    void qc.invalidateQueries({ queryKey: ["dash-tournament", tournamentId] })
    void qc.invalidateQueries({ queryKey: ["dash-editions", tournamentId] })
  }

  function setColor(key: ThemeColorKey, value: string) {
    setDraft((prev) => ({ ...prev, colors: { ...prev.colors, [key]: value } }))
  }

  const upload = useMutation({
    mutationFn: (input: { asset: TournamentBrandAsset; file: File }) =>
      uploadTournamentAsset(tournamentId, input.asset, input.file),
    onSuccess: (_data, input) => {
      notify.success(
        t("dashboard:tournament.branding.assetUploaded", {
          asset: t(`dashboard:tournament.branding.asset.${input.asset}`),
        }),
      )
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const remove = useMutation({
    mutationFn: (asset: TournamentBrandAsset) => clearTournamentAsset(tournamentId, asset),
    onSuccess: (_data, asset) => {
      notify.success(
        t("dashboard:tournament.branding.assetRemoved", {
          asset: t(`dashboard:tournament.branding.asset.${asset}`),
        }),
      )
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const saveTheme = useMutation({
    mutationFn: () => patchTournamentTheme(tournamentId, patchFromDraft(draft)),
    onSuccess: () => {
      notify.success(t("dashboard:tournament.branding.themeSaved"))
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const errors = validateDraft(draft)

  async function confirmRemove(asset: TournamentBrandAsset) {
    const label = t(`dashboard:tournament.branding.asset.${asset}`)
    const ok = await feedback.confirm({
      title: t("dashboard:tournament.branding.removeAsset", { asset: label }),
      destructive: true,
    })
    if (ok) remove.mutate(asset)
  }

  function resetAll() {
    setDraft({ font: "default", colors: emptyColors() })
  }

  return (
    <Stack spacing="loose" className="tournament-branding">

      <Panel variant="glass">
        <Stack spacing="tight">
          <Text className="tournament-branding__title">{t("dashboard:tournament.branding.assets")}</Text>
          <Text muted>{t("dashboard:tournament.branding.assetsHint")}</Text>
          <div className="tournament-branding__assets">
            {ASSET_KINDS.map((asset) => {
              const url = assetUrls[asset]
              return (
                <div key={asset} className="tournament-branding__asset">
                  <span className="tournament-branding__asset-label">
                    {t(`dashboard:tournament.branding.asset.${asset}`)}
                  </span>
                  <span className="tournament-branding__asset-size">
                    {t("dashboard:tournament.branding.sizeHint", {
                      size: t(`dashboard:tournament.branding.size.${asset}`),
                    })}
                  </span>
                  <div
                    className={`tournament-branding__preview tournament-branding__preview--${asset}`}
                  >
                    {url ? (
                      <img src={url} alt="" className="tournament-branding__image" />
                    ) : (
                      <span className="tournament-branding__empty">
                        {t("dashboard:tournament.branding.empty")}
                      </span>
                    )}
                  </div>
                  <input
                    ref={(node) => {
                      fileInputs.current[asset] = node
                    }}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico"
                    className="tournament-branding__file"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) upload.mutate({ asset, file })
                      e.target.value = ""
                    }}
                  />
                  <Toolbar>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={upload.isPending && upload.variables?.asset === asset}
                      onClick={() => fileInputs.current[asset]?.click()}
                    >
                      {url
                        ? t("dashboard:tournament.branding.replace")
                        : t("dashboard:tournament.branding.upload")}
                    </Button>
                    {url ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={remove.isPending && remove.variables === asset}
                        onClick={() => void confirmRemove(asset)}
                      >
                        {t("dashboard:tournament.branding.remove")}
                      </Button>
                    ) : null}
                  </Toolbar>
                </div>
              )
            })}
          </div>
        </Stack>
      </Panel>

      <div className="tournament-branding__editor">
        <Panel variant="glass">
          <Stack spacing="tight">
            <Text className="tournament-branding__title">{t("dashboard:tournament.branding.theme")}</Text>
            <Text muted>{t("dashboard:tournament.branding.themeHint")}</Text>

                <Stack spacing="tight">
                  <Text className="tournament-branding__group">{t("dashboard:tournament.branding.font")}</Text>
                  <Segmented
                    aria-label={t("dashboard:tournament.branding.font")}
                    value={draft.font}
                    onValueChange={(font) => setDraft((prev) => ({ ...prev, font: siteFontSchema.parse(font) }))}
                    options={siteFontSchema.options.map((value) => ({
                      value,
                      label: t(`dashboard:tournament.branding.fontName.${value}`),
                    }))}
                  />
                  <Text muted>{t("dashboard:tournament.branding.paletteHint")}</Text>
                  <Toolbar className="tournament-branding__presets">
                    {THEME_PRESETS.map((preset) => (
                      <Button
                        key={preset.id}
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, colors: { ...prev.colors, ...preset.colors } }))
                        }
                      >
                        {t(`dashboard:portal.preset.${preset.id}`)}
                      </Button>
                    ))}
                  </Toolbar>
                  {COLOR_GROUPS.map((group) => (
                    <Stack key={group.id} spacing="tight">
                      <Text className="tournament-branding__group">
                        {t(`dashboard:tournament.branding.colorGroup.${group.id}`)}
                      </Text>
                      <div className="tournament-branding__palette">
                        {group.keys.map((key) => {
                          const label = t(`dashboard:tournament.branding.color.${key}`)
                          const value = draft.colors[key]
                          const invalid = errors.colors.includes(key)
                          return (
                            <Field key={key}>
                              <FieldLabel>{label}</FieldLabel>
                              <div className="tournament-branding__color-row">
                                <HexColorField aria-label={label} value={swatchValue(value)} onChange={(next) => setColor(key, next)} />
                                <Input
                                  value={value}
                                  placeholder="#3e9ad6"
                                  maxLength={64}
                                  aria-invalid={invalid || undefined}
                                  onChange={(e) => setColor(key, e.target.value)}
                                />
                              </div>
                              {invalid ? (
                                <Text muted className="tournament-branding__error">
                                  {t("dashboard:tournament.branding.invalidColor")}
                                </Text>
                              ) : null}
                            </Field>
                          )
                        })}
                      </div>
                    </Stack>
                  ))}
                </Stack>

            <Toolbar>
              <Button variant="outline" disabled={saveTheme.isPending} onClick={resetAll}>
                {t("dashboard:tournament.branding.resetTheme")}
              </Button>
              <Button disabled={hasErrors(errors)} loading={saveTheme.isPending} onClick={() => saveTheme.mutate()}>
                {t("dashboard:tournament.branding.saveTheme")}
              </Button>
            </Toolbar>
          </Stack>
        </Panel>

        <Panel variant="glass" className="tournament-branding__preview-panel">
          <Stack spacing="tight">
            <Text className="tournament-branding__title">{t("dashboard:customize.preview")}</Text>
            <BrandingPreview
              draft={draft}
              assets={assets}
              background={background}
              t={t}
            />
          </Stack>
        </Panel>
      </div>
    </Stack>
  )
}
