"use client"

import { Text } from "@osutourney/ui"
import type { PortalBlockStyleDto } from "@osutourney/contracts"
import { SPACING_PRESETS, UnitField } from "./unit-field"

type SpacingSide = "top" | "right" | "bottom" | "left"
type SpacingBox = NonNullable<PortalBlockStyleDto["padding"]>
type StylePatch = Partial<PortalBlockStyleDto>
type Axis = "x" | "y"

const SIDES: SpacingSide[] = ["top", "right", "bottom", "left"]

function asBox(value: unknown): SpacingBox {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  return value as SpacingBox
}

function sideValue(box: SpacingBox, all: string | number | undefined, side: SpacingSide): string {
  const direct = box[side]
  if (direct !== undefined && direct !== "") return String(direct)
  if (all !== undefined && all !== "") return String(all)
  return ""
}

function axisValue(box: SpacingBox, all: string | number | undefined, axis: Axis): string {
  if (axis === "x") {
    const left = sideValue(box, all, "left")
    const right = sideValue(box, all, "right")
    if (left && right && left === right) return left
    if (left && !right) return left
    if (right && !left) return right
    return ""
  }
  const top = sideValue(box, all, "top")
  const bottom = sideValue(box, all, "bottom")
  if (top && bottom && top === bottom) return top
  if (top && !bottom) return top
  if (bottom && !top) return bottom
  return ""
}

function spacingPresets(t: (key: string) => string) {
  return SPACING_PRESETS.map((p) => ({
    value: p.value,
    label: t(
      `dashboard:portal.spacingPreset.${
        p.value === "0" ? "none" : p.value === "8" ? "compact" : p.value === "16" ? "normal" : "wide"
      }`,
    ),
  }))
}

function SideField({
  label,
  value,
  onChange,
  ariaLabel,
  presets,
}: {
  label: string
  value: string
  onChange: (next: string | undefined) => void
  ariaLabel: string
  presets?: Array<{ value: string; label: string }>
}) {
  return (
    <label className="portal-spacing__field">
      <Text muted className="portal-spacing__field-label">
        {label}
      </Text>
      <UnitField
        value={value}
        onChange={onChange}
        allowAuto={false}
        ariaLabel={ariaLabel}
        presets={presets}
      />
    </label>
  )
}

/** Margin/padding editor: uniform, X/Y axes, and individual sides. */
export function SpacingBoxEditor({
  style,
  onChange,
  t,
}: {
  style: PortalBlockStyleDto
  onChange: (patch: StylePatch) => void
  t: (key: string) => string
}) {
  const margin = asBox(style.margin)
  const padding = asBox(style.padding)
  const presets = spacingPresets(t)

  function seededBox(kind: "margin" | "padding"): SpacingBox {
    const box = asBox(kind === "margin" ? style.margin : style.padding)
    const all = kind === "margin" ? style.marginAll : style.paddingAll
    const next: SpacingBox = {}
    for (const side of SIDES) {
      const value = sideValue(box, all, side)
      if (value) next[side] = value
    }
    return next
  }

  function setAll(kind: "margin" | "padding", value: string | undefined) {
    const trimmed = value?.trim() ?? ""
    if (!trimmed) {
      onChange(
        kind === "margin"
          ? { marginAll: undefined, margin: undefined }
          : { paddingAll: undefined, padding: undefined },
      )
      return
    }
    onChange(
      kind === "margin"
        ? { marginAll: trimmed, margin: undefined }
        : { paddingAll: trimmed, padding: undefined },
    )
  }

  function setAxis(kind: "margin" | "padding", axis: Axis, value: string | undefined) {
    const trimmed = value?.trim() ?? ""
    const next = seededBox(kind)
    const sides: SpacingSide[] = axis === "x" ? ["left", "right"] : ["top", "bottom"]
    for (const side of sides) {
      if (!trimmed) delete next[side]
      else next[side] = trimmed
    }
    const empty = SIDES.every((key) => next[key] === undefined)
    if (kind === "margin") onChange({ marginAll: undefined, margin: empty ? undefined : next })
    else onChange({ paddingAll: undefined, padding: empty ? undefined : next })
  }

  function setSide(kind: "margin" | "padding", side: SpacingSide, value: string | undefined) {
    const trimmed = value?.trim() ?? ""
    const next = seededBox(kind)
    if (!trimmed) delete next[side]
    else next[side] = trimmed
    const empty = SIDES.every((key) => next[key] === undefined)
    if (kind === "margin") onChange({ marginAll: undefined, margin: empty ? undefined : next })
    else onChange({ paddingAll: undefined, padding: empty ? undefined : next })
  }

  function renderGroup(kind: "margin" | "padding") {
    const box = kind === "margin" ? margin : padding
    const all = kind === "margin" ? style.marginAll : style.paddingAll
    const title =
      kind === "margin" ? t("dashboard:portal.spacingMargin") : t("dashboard:portal.spacingPadding")
    const allLabel =
      kind === "margin"
        ? t("dashboard:portal.spacingMarginAll")
        : t("dashboard:portal.spacingPaddingAll")
    const xLabel =
      kind === "margin" ? t("dashboard:portal.spacingMarginX") : t("dashboard:portal.spacingPaddingX")
    const yLabel =
      kind === "margin" ? t("dashboard:portal.spacingMarginY") : t("dashboard:portal.spacingPaddingY")
    const allValue = all !== undefined && all !== "" ? String(all) : ""

    return (
      <div className="portal-spacing__group" key={kind}>
        <Text className="portal-spacing__group-title">{title}</Text>
        <SideField
          label={allLabel}
          value={allValue}
          onChange={(next) => setAll(kind, next)}
          ariaLabel={allLabel}
          presets={presets}
        />
        <div className="portal-spacing__grid portal-spacing__grid--axes">
          <SideField
            label={yLabel}
            value={axisValue(box, all, "y")}
            onChange={(next) => setAxis(kind, "y", next)}
            ariaLabel={yLabel}
          />
          <SideField
            label={xLabel}
            value={axisValue(box, all, "x")}
            onChange={(next) => setAxis(kind, "x", next)}
            ariaLabel={xLabel}
          />
        </div>
        <div className="portal-spacing__grid">
          <SideField
            label={t("dashboard:portal.spacingSideTop")}
            value={sideValue(box, all, "top")}
            onChange={(next) => setSide(kind, "top", next)}
            ariaLabel={`${title} top`}
          />
          <SideField
            label={t("dashboard:portal.spacingSideRight")}
            value={sideValue(box, all, "right")}
            onChange={(next) => setSide(kind, "right", next)}
            ariaLabel={`${title} right`}
          />
          <SideField
            label={t("dashboard:portal.spacingSideBottom")}
            value={sideValue(box, all, "bottom")}
            onChange={(next) => setSide(kind, "bottom", next)}
            ariaLabel={`${title} bottom`}
          />
          <SideField
            label={t("dashboard:portal.spacingSideLeft")}
            value={sideValue(box, all, "left")}
            onChange={(next) => setSide(kind, "left", next)}
            ariaLabel={`${title} left`}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="portal-spacing">
      {renderGroup("margin")}
      {renderGroup("padding")}
    </div>
  )
}
