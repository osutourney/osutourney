"use client"

import {
  Button,
  Checkbox,
  Field,
  FieldLabel,
  Input,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import type { EditionPortalDto } from "@osutourney/contracts"
import { FormField } from "@/components/form-field"
import { EDITION_MODULE_KEYS } from "@/features/settings/config"
import {
  editionModules,
  type EditionModules,
} from "@/lib/edition-portal-theme"
import { SIZE_NUMBER_KEYS, draftFromTournament, fontPatch, type FontRole } from "@/features/tournament-branding/branding-draft"
import { FontCombobox } from "@/features/tournament-branding/theme-controls"
import { ShapeFields, TypographyScaleFields } from "@/features/tournament-branding/theme-fields"
import { THEME_PRESETS } from "./portal-library"

type Bag = Record<string, unknown>

function asBag(value: unknown): Bag {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Bag : {}
}

function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === "") return undefined
  const parsed = Number(value)
  return Number.isNaN(parsed) ? undefined : parsed
}

function normalizeHex(value: string, fallback = "#3e9ad6") {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback
}

function ImageField({
  labelKey,
  value,
  onChange,
  t,
}: {
  labelKey: string
  value: unknown
  onChange: (value: string | undefined) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}) {
  return (
    <FormField label={t(labelKey)}>
      <Input
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value || undefined)}
        placeholder="https://…"
      />
    </FormField>
  )
}

export function PortalThemePanel({
  theme,
  modules: modulesProp,
  modulesEditable = true,
  onThemeChange,
  t,
}: {
  theme: EditionPortalDto["theme"]
  modules?: EditionModules
  modulesEditable?: boolean
  onThemeChange: (next: EditionPortalDto["theme"]) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}) {
  const modules = modulesProp ?? editionModules({ portal: { theme: theme ?? {} } })
  const current = asBag(theme)
  const settings = asBag(current.settings)
  const colors = asBag(current.colors)
  const fonts = asBag(current.fonts)
  const images = asBag(current.images)
  const themeDraft = draftFromTournament({ settings: { theme: current } })

  function patch(patch: Record<string, unknown>) {
    onThemeChange({ ...current, ...patch })
  }

  function patchGroup(group: "colors" | "fonts" | "sizes" | "images", key: string, value: unknown) {
    const next = { ...asBag(current[group]), [key]: value }
    patch({ [group]: next })
  }

  function setFontRole(role: FontRole, value: string) {
    const changes = fontPatch(role, value, fonts)
    const next = { ...fonts }
    for (const [key, entry] of Object.entries(changes)) {
      if (entry == null) delete next[key]
      else next[key] = entry
    }
    // The legacy flat `fontFamily` would otherwise keep winning over a cleared body font.
    patch({ fonts: next, ...(role === "body" ? { fontFamily: undefined } : {}) })
  }

  function setModules(next: EditionModules) {
    patch({ settings: { ...settings, modules: next } })
  }

  function setLegacy(key: string, value: unknown) {
    patch({ [key]: value })
  }

  function colorField(labelKey: string, key: string, fallback: string) {
    const value = String(colors[key] ?? current[key] ?? fallback)
    return (
      <Field key={key}>
        <FieldLabel>{t(labelKey)}</FieldLabel>
        <div className="portal-editor__color-row">
          <input
            type="color"
            aria-label={t(labelKey)}
            value={normalizeHex(value, fallback)}
            onChange={(e) => {
              patchGroup("colors", key, e.target.value)
              if (key === "primary") setLegacy("primaryColor", e.target.value)
              if (key === "background") setLegacy("backgroundColor", e.target.value)
            }}
          />
          <Input
            value={value}
            onChange={(e) => {
              const next = e.target.value || undefined
              patchGroup("colors", key, next)
              if (key === "primary") setLegacy("primaryColor", next)
              if (key === "background") setLegacy("backgroundColor", next)
            }}
          />
        </div>
      </Field>
    )
  }

  return (
    <Stack spacing="tight" className="portal-editor__theme-panel">
      <Text muted>{t("dashboard:portal.themeHint")}</Text>

      <div className="portal-editor__inspector-section">
        <Text className="portal-editor__column-title">{t("dashboard:portal.presets")}</Text>
        <Toolbar>
          {THEME_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              size="sm"
              variant="outline"
              onClick={() => {
                const fontFamily =
                  "fontFamily" in preset && typeof preset.fontFamily === "string"
                    ? preset.fontFamily
                    : undefined
                patch({
                  colors: {
                    ...colors,
                    ...preset.colors,
                  },
                  primaryColor: preset.colors.primary,
                  backgroundColor: preset.colors.background,
                  ...(fontFamily
                    ? {
                        fontFamily,
                        fonts: { ...fonts, bodyFont: fontFamily },
                      }
                    : {}),
                })
              }}
            >
              {t(`dashboard:portal.preset.${preset.id}`)}
            </Button>
          ))}
        </Toolbar>
      </div>

      <div className="portal-editor__inspector-section">
        <Text className="portal-editor__column-title">{t("dashboard:customize.colors")}</Text>
        <div className="portal-editor__theme-compact">
          {colorField("dashboard:portal.primaryColor", "primary", "#3e9ad6")}
          {colorField("dashboard:portal.background", "background", "#0b0f14")}
          {colorField("dashboard:customize.colorAccent", "accent", "#f97316")}
          {colorField("dashboard:customize.colorSurface", "surface", "#151b23")}
          {colorField("dashboard:customize.colorText", "text", "#f8fafc")}
          {colorField("dashboard:customize.colorMuted", "muted", "#94a3b8")}
          {colorField("dashboard:customize.colorBorder", "border", "#273244")}
          {colorField("dashboard:customize.colorLink", "link", "#38bdf8")}
        </div>
      </div>

      <div className="portal-editor__inspector-section">
        <Text className="portal-editor__column-title">{t("dashboard:customize.fonts")}</Text>
        <div className="portal-editor__theme-compact">
          <FontCombobox
            label={t("dashboard:customize.bodyFont")}
            value={themeDraft.fonts.body}
            placeholder={t("dashboard:tournament.branding.fontPlaceholder")}
            onChange={(value) => setFontRole("body", value)}
            t={t}
          />
          <FontCombobox
            label={t("dashboard:customize.headingFont")}
            value={themeDraft.fonts.heading}
            placeholder={t("dashboard:tournament.branding.fontPlaceholder")}
            onChange={(value) => setFontRole("heading", value)}
            t={t}
          />
        </div>
        <TypographyScaleFields
          fonts={themeDraft.fonts}
          onChange={(key, value) => patchGroup("fonts", key, numberOrUndefined(value))}
          t={t}
        />
        <Text muted>{t("dashboard:portal.fontFilesFromTournament")}</Text>
      </div>

      <div className="portal-editor__inspector-section">
        <Text className="portal-editor__column-title">{t("dashboard:customize.sizes")}</Text>
        <ShapeFields
          sizes={themeDraft.sizes}
          onChange={(key, value) =>
            patchGroup("sizes", key, (SIZE_NUMBER_KEYS as readonly string[]).includes(key) ? numberOrUndefined(value) : value || undefined)
          }
          t={t}
        />
      </div>

      <div className="portal-editor__inspector-section">
        <Text className="portal-editor__column-title">{t("dashboard:customize.images")}</Text>
        <div className="portal-editor__theme-compact">
          <ImageField
            labelKey="dashboard:customize.imageIcon"
            value={images.icon}
            onChange={(value) => patchGroup("images", "icon", value)}
            t={t}
          />
          <ImageField
            labelKey="dashboard:customize.imageCover"
            value={images.cover}
            onChange={(value) => patchGroup("images", "cover", value)}
            t={t}
          />
          <ImageField
            labelKey="dashboard:customize.imageBanner"
            value={images.banner}
            onChange={(value) => patchGroup("images", "banner", value)}
            t={t}
          />
          <ImageField
            labelKey="dashboard:customize.imageFavicon"
            value={images.favicon}
            onChange={(value) => patchGroup("images", "favicon", value)}
            t={t}
          />
          <ImageField
            labelKey="dashboard:customize.imageBackground"
            value={images.background}
            onChange={(value) => patchGroup("images", "background", value)}
            t={t}
          />
        </div>
      </div>

      <div className="portal-editor__inspector-section">
        <Text className="portal-editor__column-title">{t("dashboard:portal.navModules")}</Text>
        <Text muted>
          {modulesEditable
            ? t("dashboard:portal.navModulesHint")
            : t("dashboard:portal.modulesManagedInSettings")}
        </Text>
        <Stack spacing="tight">
          {EDITION_MODULE_KEYS.map((key) => (
            <label key={key} className="portal-editor__check-row">
              <Checkbox
                checked={modules[key] ?? false}
                disabled={!modulesEditable}
                onCheckedChange={(checked) => setModules({ ...modules, [key]: checked === true })}
              />
              <span>
                {t(`dashboard:portal.module${key.charAt(0).toUpperCase()}${key.slice(1)}`)}
              </span>
            </label>
          ))}
        </Stack>
      </div>

      <Text muted>{t("dashboard:portal.brandFromTournament")}</Text>
    </Stack>
  )
}
