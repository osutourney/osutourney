"use client"

import { Text } from "@osutourney/ui"
import type { PortalBlockStyleDto } from "@osutourney/contracts"
import { SPACING_PRESETS, UnitField } from "./unit-field"

type Corner = "topLeft" | "topRight" | "bottomRight" | "bottomLeft"
type CornersBox = NonNullable<PortalBlockStyleDto["borderRadiusCorners"]>
type StylePatch = Partial<PortalBlockStyleDto>

const CORNERS: Corner[] = ["topLeft", "topRight", "bottomRight", "bottomLeft"]

function asCorners(value: unknown): CornersBox {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  return value as CornersBox
}

function cornerValue(
  box: CornersBox,
  all: string | number | undefined,
  corner: Corner,
): string {
  const direct = box[corner]
  if (direct !== undefined && direct !== "") return String(direct)
  if (all !== undefined && all !== "") return String(all)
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

/** Corner radius: one value for all corners, or each corner independently. */
export function RadiusBoxEditor({
  style,
  onChange,
  t,
}: {
  style: PortalBlockStyleDto
  onChange: (patch: StylePatch) => void
  t: (key: string) => string
}) {
  const corners = asCorners(style.borderRadiusCorners)
  const presets = spacingPresets(t)
  const allValue =
    style.borderRadius !== undefined && style.borderRadius !== ""
      ? String(style.borderRadius)
      : ""

  function seededCorners(): CornersBox {
    const next: CornersBox = {}
    for (const corner of CORNERS) {
      const value = cornerValue(corners, style.borderRadius, corner)
      if (value) next[corner] = value
    }
    return next
  }

  function setAll(value: string | undefined) {
    const trimmed = value?.trim() ?? ""
    if (!trimmed) {
      onChange({ borderRadius: undefined, borderRadiusCorners: undefined })
      return
    }
    onChange({ borderRadius: trimmed, borderRadiusCorners: undefined })
  }

  function setCorner(corner: Corner, value: string | undefined) {
    const trimmed = value?.trim() ?? ""
    const next = seededCorners()
    if (!trimmed) delete next[corner]
    else next[corner] = trimmed
    const empty = CORNERS.every((key) => next[key] === undefined)
    onChange({ borderRadius: undefined, borderRadiusCorners: empty ? undefined : next })
  }

  return (
    <div className="portal-spacing__group">
      <label className="portal-spacing__field">
        <Text muted className="portal-spacing__field-label">
          {t("dashboard:portal.styleRadiusAll")}
        </Text>
        <UnitField
          value={allValue}
          onChange={setAll}
          allowAuto={false}
          presets={presets}
          ariaLabel={t("dashboard:portal.styleRadiusAll")}
        />
      </label>
      <div className="portal-spacing__grid">
        {(
          [
            ["topLeft", "dashboard:portal.styleRadiusTopLeft"],
            ["topRight", "dashboard:portal.styleRadiusTopRight"],
            ["bottomLeft", "dashboard:portal.styleRadiusBottomLeft"],
            ["bottomRight", "dashboard:portal.styleRadiusBottomRight"],
          ] as const
        ).map(([corner, key]) => (
          <label key={corner} className="portal-spacing__field">
            <Text muted className="portal-spacing__field-label">
              {t(key)}
            </Text>
            <UnitField
              value={cornerValue(corners, style.borderRadius, corner)}
              onChange={(next) => setCorner(corner, next)}
              allowAuto={false}
              ariaLabel={t(key)}
            />
          </label>
        ))}
      </div>
    </div>
  )
}
