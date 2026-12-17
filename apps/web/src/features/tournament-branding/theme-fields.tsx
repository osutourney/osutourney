"use client"

import { Button, Input, Stack, Text, Toolbar } from "@osutourney/ui"
import type { ReactNode } from "react"
import {
  type BackgroundEffectNumberKey,
  type BrandingDraft,
  type FontNumberKey,
  type SizeNumberKey,
  type SizeTextKey,
} from "./branding-draft"
import { FormField, type FormFieldOptionHelp } from "@/components/form-field"
import { ThemeNumberField, ThemeSelectField, type ThemeOption, type ThemeT } from "./theme-controls"

type SizeKey = SizeTextKey | SizeNumberKey

/** Explicit keys keep the i18n key checker able to see every label. */
type KeyedOptions = Array<[value: string, key: string]>

const RADIUS_STEPS: KeyedOptions = [
  ["none", "dashboard:customize.radiusNone"],
  ["sm", "dashboard:customize.radiusSm"],
  ["md", "dashboard:customize.radiusMd"],
  ["lg", "dashboard:customize.radiusLg"],
  ["xl", "dashboard:customize.radiusXl"],
  ["full", "dashboard:customize.radiusFull"],
]
const BORDER_WIDTHS: KeyedOptions = [
  ["thin", "dashboard:customize.borderThin"],
  ["default", "dashboard:customize.borderDefault"],
  ["thick", "dashboard:customize.borderThick"],
]
const SHADOWS: KeyedOptions = [
  ["none", "dashboard:customize.shadowNone"],
  ["soft", "dashboard:customize.shadowSoft"],
  ["strong", "dashboard:customize.shadowStrong"],
]
const CARD_STYLES: KeyedOptions = [
  ["flat", "dashboard:customize.cardFlat"],
  ["outlined", "dashboard:customize.cardOutlined"],
  ["elevated", "dashboard:customize.cardElevated"],
  ["glass", "dashboard:customize.cardGlass"],
]
const DENSITIES: KeyedOptions = [
  ["compact", "dashboard:customize.densityCompact"],
  ["comfortable", "dashboard:customize.densityComfortable"],
  ["spacious", "dashboard:customize.densitySpacious"],
]
const ATMOSPHERES: KeyedOptions = [
  ["flat", "dashboard:customize.atmosphereFlat"],
  ["soft", "dashboard:customize.atmosphereSoft"],
  ["vivid", "dashboard:customize.atmosphereVivid"],
]
const CHIP_STYLES: KeyedOptions = [
  ["subtle", "dashboard:customize.chipSubtle"],
  ["pill", "dashboard:customize.chipPill"],
  ["bold", "dashboard:customize.chipBold"],
]
const CONTENT_WIDTHS: KeyedOptions = [
  ["narrow", "dashboard:customize.widthNarrow"],
  ["default", "dashboard:customize.widthDefault"],
  ["wide", "dashboard:customize.widthWide"],
]
const WEIGHTS: KeyedOptions = [
  ["300", "dashboard:customize.weight300"],
  ["400", "dashboard:customize.weight400"],
  ["500", "dashboard:customize.weight500"],
  ["600", "dashboard:customize.weight600"],
  ["700", "dashboard:customize.weight700"],
  ["800", "dashboard:customize.weight800"],
]

function options(t: ThemeT, list: KeyedOptions): ThemeOption[] {
  return list.map(([value, key]) => ({ value, label: t(key) }))
}

/** Per-option explanations keyed by option value; literal keys keep the i18n checker aware. */
const CARD_STYLE_HELP: Record<string, string> = {
  flat: "dashboard:customize.cardStyleHelp.flat",
  outlined: "dashboard:customize.cardStyleHelp.outlined",
  elevated: "dashboard:customize.cardStyleHelp.elevated",
  glass: "dashboard:customize.cardStyleHelp.glass",
}
const DENSITY_HELP: Record<string, string> = {
  compact: "dashboard:customize.densityHelp.compact",
  comfortable: "dashboard:customize.densityHelp.comfortable",
  spacious: "dashboard:customize.densityHelp.spacious",
}
const ATMOSPHERE_HELP: Record<string, string> = {
  flat: "dashboard:customize.atmosphereHelp.flat",
  soft: "dashboard:customize.atmosphereHelp.soft",
  vivid: "dashboard:customize.atmosphereHelp.vivid",
}
const CHIP_STYLE_HELP: Record<string, string> = {
  subtle: "dashboard:customize.chipStyleHelp.subtle",
  pill: "dashboard:customize.chipStyleHelp.pill",
  bold: "dashboard:customize.chipStyleHelp.bold",
}

/** One-click shape pack that mirrors the denser platform arena look (still fully editable). */
export const ARENA_SHAPE_PRESET: Partial<Record<SizeTextKey, string>> = {
  cardStyle: "glass",
  density: "compact",
  atmosphere: "vivid",
  chipStyle: "pill",
  shadow: "soft",
  radius: "xl",
  radiusCards: "xl",
  borderWidth: "thin",
}

function helpFor(
  t: ThemeT,
  list: KeyedOptions,
  help: Record<string, string>,
): FormFieldOptionHelp[] {
  return list.map(([value, key]) => ({ label: t(key), description: t(help[value] ?? key) }))
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack spacing="tight">
      <Text className="tournament-branding__group">{title}</Text>
      <div className="tournament-branding__fields">{children}</div>
    </Stack>
  )
}

/** Shape and density controls shared by the tournament branding and edition portal panels. */
export function ShapeFields({
  sizes,
  invalid,
  onChange,
  t,
}: {
  sizes: BrandingDraft["sizes"]
  invalid?: boolean
  onChange: (key: SizeKey, value: string) => void
  t: ThemeT
}) {
  const radiusSteps = options(t, RADIUS_STEPS)
  const select = (
    key: SizeTextKey,
    label: string,
    list: ThemeOption[],
    fallbackValue: string,
    description: string,
    optionsHelp?: FormFieldOptionHelp[],
  ) => (
    <ThemeSelectField
      label={label}
      description={description}
      optionsHelp={optionsHelp}
      value={sizes[key]}
      options={list}
      fallbackValue={fallbackValue}
      onChange={(value) => onChange(key, value)}
    />
  )
  const radiusOverrideHint = t("dashboard:customize.radiusOverrideHint")
  const applyArena = () => {
    for (const [key, value] of Object.entries(ARENA_SHAPE_PRESET)) {
      onChange(key as SizeKey, value)
    }
  }
  return (
    <Stack spacing="loose">
      <Section title={t("dashboard:customize.sectionLookPacks")}>
        <Text muted>{t("dashboard:customize.lookPacksHint")}</Text>
        <Toolbar>
          <Button size="sm" variant="secondary" onClick={applyArena}>
            {t("dashboard:customize.lookPackArena")}
          </Button>
        </Toolbar>
      </Section>

      <Section title={t("dashboard:customize.sectionRadius")}>
        {select("radius", t("dashboard:customize.radius"), radiusSteps, "lg", t("dashboard:customize.radiusHint"))}
        <ThemeNumberField
          label={t("dashboard:customize.radiusPx")}
          hint={t("dashboard:customize.radiusPxHint")}
          value={sizes.radiusPx}
          min={0}
          max={32}
          step={1}
          invalid={invalid}
          onChange={(value) => onChange("radiusPx", value)}
        />
        {select("radiusButtons", t("dashboard:customize.radiusButtons"), radiusSteps, "md", radiusOverrideHint)}
        {select("radiusCards", t("dashboard:customize.radiusCards"), radiusSteps, "md", radiusOverrideHint)}
        {select("radiusInputs", t("dashboard:customize.radiusInputs"), radiusSteps, "md", radiusOverrideHint)}
      </Section>

      <Section title={t("dashboard:customize.sectionBorders")}>
        {select(
          "borderWidth",
          t("dashboard:customize.borderWidth"),
          options(t, BORDER_WIDTHS),
          "thin",
          t("dashboard:customize.borderWidthHint"),
        )}
        {select(
          "shadow",
          t("dashboard:customize.shadow"),
          options(t, SHADOWS),
          "soft",
          t("dashboard:customize.shadowHint"),
        )}
        {select(
          "cardStyle",
          t("dashboard:customize.cardStyle"),
          options(t, CARD_STYLES),
          "glass",
          t("dashboard:customize.cardStyleHint"),
          helpFor(t, CARD_STYLES, CARD_STYLE_HELP),
        )}
      </Section>

      <Section title={t("dashboard:customize.sectionAtmosphere")}>
        {select(
          "atmosphere",
          t("dashboard:customize.atmosphere"),
          options(t, ATMOSPHERES),
          "soft",
          t("dashboard:customize.atmosphereHint"),
          helpFor(t, ATMOSPHERES, ATMOSPHERE_HELP),
        )}
        {select(
          "chipStyle",
          t("dashboard:customize.chipStyle"),
          options(t, CHIP_STYLES),
          "pill",
          t("dashboard:customize.chipStyleHint"),
          helpFor(t, CHIP_STYLES, CHIP_STYLE_HELP),
        )}
      </Section>

      <Section title={t("dashboard:customize.sectionDensity")}>
        {select(
          "density",
          t("dashboard:customize.density"),
          options(t, DENSITIES),
          "compact",
          t("dashboard:customize.densityHint"),
          helpFor(t, DENSITIES, DENSITY_HELP),
        )}
        <ThemeNumberField
          label={t("dashboard:customize.scale")}
          hint={t("dashboard:customize.scaleHint")}
          value={sizes.scale}
          min={0.8}
          max={1.3}
          step={0.05}
          invalid={invalid}
          onChange={(value) => onChange("scale", value)}
        />
      </Section>

      <Section title={t("dashboard:customize.sectionContent")}>
        {select(
          "contentWidth",
          t("dashboard:customize.contentWidth"),
          options(t, CONTENT_WIDTHS),
          "default",
          t("dashboard:customize.contentWidthHint"),
        )}
      </Section>
    </Stack>
  )
}

/** Weight, size and spacing controls shared by both panels. */
export function TypographyScaleFields({
  fonts,
  invalid,
  onChange,
  t,
}: {
  fonts: BrandingDraft["fonts"]
  invalid?: boolean
  onChange: (key: FontNumberKey, value: string) => void
  t: ThemeT
}) {
  const weights = options(t, WEIGHTS)
  return (
    <Stack spacing="tight">
      <Text className="tournament-branding__group">{t("dashboard:customize.sectionTextScale")}</Text>
      <div className="tournament-branding__fields">
        <ThemeSelectField
          label={t("dashboard:customize.bodyWeight")}
          description={t("dashboard:customize.bodyWeightHint")}
          value={fonts.bodyWeight}
          options={weights}
          fallbackValue="400"
          onChange={(value) => onChange("bodyWeight", value)}
        />
        <ThemeSelectField
          label={t("dashboard:customize.headingWeight")}
          description={t("dashboard:customize.headingWeightHint")}
          value={fonts.headingWeight}
          options={weights}
          fallbackValue="700"
          onChange={(value) => onChange("headingWeight", value)}
        />
        <ThemeNumberField
          label={t("dashboard:customize.baseSize")}
          hint={t("dashboard:customize.baseSizeHint")}
          value={fonts.baseSize}
          min={14}
          max={20}
          step={0.5}
          invalid={invalid}
          onChange={(value) => onChange("baseSize", value)}
        />
        <ThemeNumberField
          label={t("dashboard:customize.headingScale")}
          hint={t("dashboard:customize.headingScaleHint")}
          value={fonts.headingScale}
          min={0.85}
          max={1.4}
          step={0.05}
          invalid={invalid}
          onChange={(value) => onChange("headingScale", value)}
        />
        <ThemeNumberField
          label={t("dashboard:customize.lineHeight")}
          hint={t("dashboard:customize.lineHeightHint")}
          value={fonts.lineHeight}
          min={1.2}
          max={2}
          step={0.05}
          invalid={invalid}
          onChange={(value) => onChange("lineHeight", value)}
        />
        <ThemeNumberField
          label={t("dashboard:customize.letterSpacing")}
          hint={t("dashboard:customize.letterSpacingHint")}
          value={fonts.letterSpacing}
          min={-0.03}
          max={0.12}
          step={0.005}
          invalid={invalid}
          onChange={(value) => onChange("letterSpacing", value)}
        />
      </div>
    </Stack>
  )
}

const FALLBACK_OVERLAY = "#000000"

function overlaySwatch(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : FALLBACK_OVERLAY
}

/** Page-background filters and tint (blur, brightness, opacity, overlay). */
export function BackgroundEffectsFields({
  effects,
  invalid,
  onChange,
  t,
}: {
  effects: BrandingDraft["backgroundEffects"]
  invalid?: boolean
  onChange: (key: BackgroundEffectNumberKey | "overlay", value: string) => void
  t: ThemeT
}) {
  return (
    <Stack spacing="tight">
      <Text muted>{t("dashboard:tournament.branding.backgroundEffectsHint")}</Text>
      <div className="tournament-branding__fields">
        <ThemeNumberField
          label={t("dashboard:tournament.branding.bgBlur")}
          hint={t("dashboard:tournament.branding.bgBlurHint")}
          value={effects.blur}
          min={0}
          max={40}
          step={1}
          invalid={invalid}
          onChange={(value) => onChange("blur", value)}
        />
        <ThemeNumberField
          label={t("dashboard:tournament.branding.bgBrightness")}
          hint={t("dashboard:tournament.branding.bgBrightnessHint")}
          value={effects.brightness}
          min={0.4}
          max={1.6}
          step={0.05}
          invalid={invalid}
          onChange={(value) => onChange("brightness", value)}
        />
        <ThemeNumberField
          label={t("dashboard:tournament.branding.bgContrast")}
          hint={t("dashboard:tournament.branding.bgContrastHint")}
          value={effects.contrast}
          min={0.5}
          max={1.5}
          step={0.05}
          invalid={invalid}
          onChange={(value) => onChange("contrast", value)}
        />
        <ThemeNumberField
          label={t("dashboard:tournament.branding.bgSaturate")}
          hint={t("dashboard:tournament.branding.bgSaturateHint")}
          value={effects.saturate}
          min={0}
          max={2}
          step={0.05}
          invalid={invalid}
          onChange={(value) => onChange("saturate", value)}
        />
        <ThemeNumberField
          label={t("dashboard:tournament.branding.bgOpacity")}
          hint={t("dashboard:tournament.branding.bgOpacityHint")}
          value={effects.opacity}
          min={0}
          max={1}
          step={0.05}
          invalid={invalid}
          onChange={(value) => onChange("opacity", value)}
        />
        <ThemeNumberField
          label={t("dashboard:tournament.branding.bgOverlayOpacity")}
          hint={t("dashboard:tournament.branding.bgOverlayOpacityHint")}
          value={effects.overlayOpacity}
          min={0}
          max={1}
          step={0.05}
          invalid={invalid}
          onChange={(value) => onChange("overlayOpacity", value)}
        />
      </div>
      <FormField
        label={t("dashboard:tournament.branding.bgOverlay")}
        description={t("dashboard:tournament.branding.bgOverlayHint")}
      >
        <div className="tournament-branding__color-row">
          <input
            type="color"
            aria-label={t("dashboard:tournament.branding.bgOverlay")}
            value={overlaySwatch(effects.overlay)}
            onChange={(e) => onChange("overlay", e.target.value)}
          />
          <Input
            value={effects.overlay}
            placeholder="#000000"
            maxLength={64}
            aria-invalid={invalid || undefined}
            onChange={(e) => onChange("overlay", e.target.value)}
          />
        </div>
      </FormField>
      {invalid ? (
        <Text muted className="tournament-branding__error">
          {t("dashboard:tournament.branding.invalidBackgroundEffects")}
        </Text>
      ) : null}
    </Stack>
  )
}
