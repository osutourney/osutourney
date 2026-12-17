"use client"

import {
  BRAND_ASSET_KINDS,
  pickTournamentBrandAssets,
  type ThemeColorKey,
} from "@osutourney/contracts"
import {
  Button,
  Field,
  FieldLabel,
  Input,
  Panel,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useRef, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { getGuildBilling } from "@/features/billing/api"
import {
  DonorFeatureGateProvider,
  PremiumBadge,
  useRequireDonor,
} from "@/features/billing/donor-feature-gate"
import {
  clearTournamentAsset,
  clearTournamentFont,
  patchTournamentTheme,
  uploadTournamentAsset,
  uploadTournamentFont,
  type TournamentBrandAsset,
  type TournamentFontRole,
} from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { THEME_PRESETS } from "@/features/portal-editor/portal-library"
import {
  COLOR_GROUPS,
  draftFromTournament,
  emptyBackgroundEffects,
  emptyColors,
  emptyFonts,
  emptySizes,
  fontFileOf,
  hasErrors,
  patchFromDraft,
  validateDraft,
  type BackgroundEffectNumberKey,
  type BrandingDraft,
} from "./branding-draft"
import { BrandingPreview } from "./branding-preview"
import { FontCombobox } from "./theme-controls"
import { BackgroundEffectsFields, ShapeFields, TypographyScaleFields } from "./theme-fields"
import "./tournament-branding-panel.css"

type T = (key: string, vars?: Record<string, string | number>) => string

const ASSET_KINDS: TournamentBrandAsset[] = [...BRAND_ASSET_KINDS, "background"]
const FALLBACK_SWATCH = "#3e9ad6"
const FONT_ROLES: TournamentFontRole[] = ["body", "heading"]

function swatchValue(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : FALLBACK_SWATCH
}

function fileName(url: string) {
  const last = url.split("?")[0]?.split("/").pop() ?? url
  try {
    return decodeURIComponent(last)
  } catch {
    return last
  }
}

export function TournamentBrandingPanel({
  tournamentId,
  guildId,
  tournament,
  t,
}: {
  tournamentId: string
  guildId?: string
  tournament: Record<string, unknown> | undefined
  t: T
}) {
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const assets = pickTournamentBrandAssets(tournament ?? {})
  const settings = (tournament?.settings ?? {}) as Record<string, unknown>
  const background = typeof settings.background === "string" ? settings.background : null
  const assetUrls: Record<TournamentBrandAsset, string | null> = { ...assets, background }
  const [draft, setDraft] = useState<BrandingDraft>(() => draftFromTournament(tournament))
  const fileInputs = useRef<Partial<Record<TournamentBrandAsset, HTMLInputElement | null>>>({})
  const fontInputs = useRef<Partial<Record<TournamentFontRole, HTMLInputElement | null>>>({})
  const billing = useQuery({
    queryKey: ["guild-billing", guildId],
    queryFn: () => getGuildBilling(guildId!),
    enabled: Boolean(guildId),
  })
  const donorActive = Boolean(billing.data?.donorActive ?? billing.data?.pro)
  const customFontOption = t("dashboard:tournament.branding.customUploadedFont")

  useEffect(() => {
    setDraft(draftFromTournament(tournament))
  }, [tournament])

  const customFontOptions = useMemo(() => {
    const extras: string[] = []
    for (const role of FONT_ROLES) {
      if (fontFileOf(tournament, role)) extras.push(customFontOption)
    }
    return [...new Set(extras)]
  }, [tournament, customFontOption])

  function refresh() {
    void qc.invalidateQueries({ queryKey: ["dash-tournament", tournamentId] })
    void qc.invalidateQueries({ queryKey: ["dash-editions", tournamentId] })
  }

  function setColor(key: ThemeColorKey, value: string) {
    setDraft((prev) => ({ ...prev, colors: { ...prev.colors, [key]: value } }))
  }

  function setFont(key: keyof BrandingDraft["fonts"], value: string) {
    setDraft((prev) => ({ ...prev, fonts: { ...prev.fonts, [key]: value } }))
  }

  function setSize(key: keyof BrandingDraft["sizes"], value: string) {
    setDraft((prev) => ({ ...prev, sizes: { ...prev.sizes, [key]: value } }))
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

  const uploadFont = useMutation({
    mutationFn: (input: { role: TournamentFontRole; file: File }) =>
      uploadTournamentFont(tournamentId, input.role, input.file),
    onSuccess: (_data, input) => {
      notify.success(
        t("dashboard:tournament.branding.fontFileUploaded", {
          role: t(`dashboard:tournament.branding.fontRole.${input.role}`),
        }),
      )
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const removeFont = useMutation({
    mutationFn: (role: TournamentFontRole) => clearTournamentFont(tournamentId, role),
    onSuccess: (_data, role) => {
      notify.success(
        t("dashboard:tournament.branding.fontFileRemoved", {
          role: t(`dashboard:tournament.branding.fontRole.${role}`),
        }),
      )
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const saveTheme = useMutation({
    mutationFn: () => patchTournamentTheme(tournamentId, patchFromDraft(draft, tournament)),
    onSuccess: () => {
      notify.success(t("dashboard:tournament.branding.themeSaved"))
      refresh()
    },
    onError: (e) => notify.error(e),
  })

  const errors = validateDraft(draft, tournament)

  async function confirmRemove(asset: TournamentBrandAsset) {
    const label = t(`dashboard:tournament.branding.asset.${asset}`)
    const ok = await feedback.confirm({
      title: t("dashboard:tournament.branding.removeAsset", { asset: label }),
      destructive: true,
    })
    if (ok) remove.mutate(asset)
  }

  async function confirmRemoveFont(role: TournamentFontRole) {
    const label = t(`dashboard:tournament.branding.fontRole.${role}`)
    const ok = await feedback.confirm({
      title: t("dashboard:tournament.branding.removeFontFile", { role: label }),
      destructive: true,
    })
    if (ok) removeFont.mutate(role)
  }

  function setBackgroundEffect(key: BackgroundEffectNumberKey | "overlay", value: string) {
    setDraft((prev) => ({
      ...prev,
      backgroundEffects: { ...prev.backgroundEffects, [key]: value },
    }))
  }

  function resetAll() {
    setDraft({
      colors: emptyColors(),
      fonts: emptyFonts(),
      sizes: emptySizes(),
      backgroundEffects: emptyBackgroundEffects(),
    })
  }

  return (
    <DonorFeatureGateProvider donorActive={donorActive} guildId={guildId}>
    <Stack spacing="loose" className="tournament-branding">
      <Text muted>{t("dashboard:tournament.branding.hint")}</Text>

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

            <Tabs defaultValue="colors">
              <TabsList>
                <TabsTrigger value="colors">{t("dashboard:tournament.branding.tabColors")}</TabsTrigger>
                <TabsTrigger value="typography">{t("dashboard:tournament.branding.tabTypography")}</TabsTrigger>
                <TabsTrigger value="shape">{t("dashboard:tournament.branding.tabShape")}</TabsTrigger>
                <TabsTrigger value="background">{t("dashboard:tournament.branding.tabBackground")}</TabsTrigger>
              </TabsList>

              <TabsContent value="colors">
                <Stack spacing="tight">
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
                                <input
                                  type="color"
                                  aria-label={label}
                                  value={swatchValue(value)}
                                  onChange={(e) => setColor(key, e.target.value)}
                                />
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
              </TabsContent>

              <TabsContent value="typography">
                <Stack spacing="loose">
                  <Text muted>{t("dashboard:tournament.branding.fontsHint")}</Text>
                  <div className="tournament-branding__fields">
                    {FONT_ROLES.map((role) => {
                      const file = fontFileOf(tournament, role)
                      const roleLabel = t(`dashboard:tournament.branding.fontRole.${role}`)
                      return (
                        <Stack key={role} spacing="tight" className="tournament-branding__font-role">
                          <FontCombobox
                            label={t(`dashboard:tournament.branding.${role}Font`)}
                            value={
                              file && !draft.fonts[role]
                                ? customFontOption
                                : draft.fonts[role]
                            }
                            placeholder={t("dashboard:tournament.branding.fontPlaceholder")}
                            invalid={errors.fonts}
                            customOptions={customFontOptions}
                            onChange={(value) => setFont(role, value === customFontOption ? "" : value)}
                            t={t}
                          />
                          <input
                            ref={(node) => {
                              fontInputs.current[role] = node
                            }}
                            type="file"
                            accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"
                            className="tournament-branding__file"
                            onChange={(e) => {
                              const picked = e.target.files?.[0]
                              if (picked) uploadFont.mutate({ role, file: picked })
                              e.target.value = ""
                            }}
                          />
                          <div className="tournament-branding__font-file">
                            <span className="tournament-branding__font-file-label">
                              {t("dashboard:tournament.branding.fontFile")}
                            </span>
                            <span className="tournament-branding__font-file-name">
                              {file ? fileName(file) : t("dashboard:tournament.branding.empty")}
                            </span>
                          </div>
                          <Toolbar>
                            <FontUploadButton
                              hasFile={Boolean(file)}
                              loading={uploadFont.isPending && uploadFont.variables?.role === role}
                              onPick={() => fontInputs.current[role]?.click()}
                            />
                            {file ? (
                              <Button
                                size="sm"
                                variant="outline"
                                loading={removeFont.isPending && removeFont.variables === role}
                                aria-label={t("dashboard:tournament.branding.removeFontFile", { role: roleLabel })}
                                onClick={() => void confirmRemoveFont(role)}
                              >
                                {t("dashboard:tournament.branding.remove")}
                              </Button>
                            ) : null}
                          </Toolbar>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                            <PremiumBadge />
                            <Text muted>{t("dashboard:tournament.branding.fontDonorRequired")}</Text>
                          </span>
                        </Stack>
                      )
                    })}
                  </div>
                  <Text muted>{t("dashboard:tournament.branding.fontFileHint")}</Text>

                  {draft.fonts.customFontUrl ? (
                    <FormField
                      label={t("dashboard:tournament.branding.legacyFont")}
                      description={t("dashboard:tournament.branding.legacyFontHint")}
                    >
                      <div className="tournament-branding__color-row">
                        <Input
                          value={draft.fonts.customFontUrl}
                          maxLength={2048}
                          aria-invalid={errors.fonts || undefined}
                          onChange={(e) => setFont("customFontUrl", e.target.value)}
                        />
                        <Button size="sm" variant="outline" onClick={() => setFont("customFontUrl", "")}>
                          {t("dashboard:tournament.branding.remove")}
                        </Button>
                      </div>
                    </FormField>
                  ) : null}
                  {errors.fonts ? (
                    <Text muted className="tournament-branding__error">
                      {t("dashboard:tournament.branding.invalidFont")}
                    </Text>
                  ) : null}

                  <TypographyScaleFields
                    fonts={draft.fonts}
                    invalid={errors.fonts}
                    onChange={(key, value) => setFont(key, value)}
                    t={t}
                  />
                </Stack>
              </TabsContent>

              <TabsContent value="shape">
                <ShapeFields
                  sizes={draft.sizes}
                  invalid={errors.sizes}
                  onChange={(key, value) => setSize(key, value)}
                  t={t}
                />
              </TabsContent>

              <TabsContent value="background">
                <BackgroundEffectsFields
                  effects={draft.backgroundEffects}
                  invalid={errors.backgroundEffects}
                  onChange={setBackgroundEffect}
                  t={t}
                />
              </TabsContent>
            </Tabs>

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
              tournament={tournament}
              assets={assets}
              background={background}
              t={t}
            />
          </Stack>
        </Panel>
      </div>
    </Stack>
    </DonorFeatureGateProvider>
  )
}

function FontUploadButton({
  hasFile,
  loading,
  onPick,
}: {
  hasFile: boolean
  loading: boolean
  onPick: () => void
}) {
  const { t } = useSiteI18n()
  const requireDonor = useRequireDonor()
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={loading}
      onClick={() => requireDonor(onPick)}
    >
      {hasFile
        ? t("dashboard:tournament.branding.replace")
        : t("dashboard:tournament.branding.upload")}
    </Button>
  )
}
