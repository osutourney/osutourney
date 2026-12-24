"use client"

import { HexColorField, NumberStepper, PortalContainerContext, Slider, TimeField } from "@osutourney/ui"
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"
import { AudioPlayer } from "@/components/audio-player/audio-player"
import { DateField, DateTimeField, pickerLabels } from "@/components/datetime-range-field"
import { EntitySelect } from "@/components/entity-select"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type NativeField = HTMLInputElement | HTMLSelectElement
type Slot = { host: HTMLElement; field?: NativeField; url?: string }

/** Fields whose native control opens a picker or list of the browser, or draws its own widget. */
const FIELDS = [
  "select:not([multiple])",
  ...["date", "datetime-local", "time", "color", "number", "range"].map((type) => `input[type="${type}"]`),
].map((selector) => `.bbx-field ${selector}`).join(", ")

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

/** Typing or dragging gives many values: the sheet hears the one it settles on. */
const SETTLE_MS = 250
const SETTLING = new Set(["number", "range", "color"])

const stop = (event: Event) => event.stopPropagation()

function mountSlots(root: HTMLElement): Slot[] {
  const players = Array.from(root.querySelectorAll<HTMLElement>("[data-bbx-audio]"), (host) => ({
    host,
    url: host.dataset.bbxAudio,
  }))
  const fields = Array.from(root.querySelectorAll<NativeField>(FIELDS), (field) => {
    const next = field.nextElementSibling
    if (next instanceof HTMLElement && next.classList.contains("bbx-control")) return { host: next, field }
    const host = document.createElement("span")
    host.className = "bbx-control"
    // The sheet hears the native field, not what the control uses inside.
    host.addEventListener("change", stop)
    host.addEventListener("input", stop)
    field.after(host)
    field.classList.add("bbx-native")
    field.tabIndex = -1
    field.setAttribute("aria-hidden", "true")
    // Its label and the browser's validation focus the native field.
    field.addEventListener("focus", () =>
      host.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled)")?.focus())
    // A click on its label would open the browser's color picker.
    field.addEventListener("click", (event) => event.preventDefault())
    return { host, field }
  })
  return [...players, ...fields]
}

/** Control of the site for a native field, which keeps the value and tells the sheet its changes. */
function FieldControl({ field, locale }: { field: NativeField; locale?: string }) {
  const { t } = useSiteI18n(locale)
  const [value, setValue] = useState(field.value)
  const label = field.closest(".bbx-field")?.querySelector(".bbx-field__label")?.textContent?.trim() || undefined
  const disabled = field.disabled
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const announcing = useRef(false)

  useEffect(() => {
    const read = () => {
      if (!announcing.current) setValue(field.value)
    }
    // Fields go back to their first value after the event.
    const onReset = () => window.setTimeout(read)
    const { form } = field
    field.addEventListener("change", read)
    form?.addEventListener("reset", onReset)
    return () => {
      field.removeEventListener("change", read)
      form?.removeEventListener("reset", onReset)
      clearTimeout(settling.current)
    }
  }, [field])

  const change = (next: string) => {
    field.value = next
    // As typed: the native field is empty while a number is not finished ("1.").
    setValue(next)
    const announce = () => {
      announcing.current = true
      field.dispatchEvent(new Event("change", { bubbles: true }))
      announcing.current = false
    }
    field.dispatchEvent(new Event("input", { bubbles: true }))
    clearTimeout(settling.current)
    if (SETTLING.has(field.type)) settling.current = setTimeout(announce, SETTLE_MS)
    else announce()
  }

  if (field instanceof HTMLSelectElement) {
    const options = Array.from(field.options)
    const hint = options.find((option) => option.value === "" && option.disabled)
    return (
      <EntitySelect
        value={hint && value === "" ? null : value}
        options={options.filter((option) => option !== hint)
          .map((option) => ({ value: option.value, label: option.text, disabled: option.disabled }))}
        placeholder={hint?.text}
        disabled={disabled}
        aria-label={label}
        onValueChange={(next) => change(next ?? "")}
      />
    )
  }

  const bound = (raw: string) => (raw === "" ? undefined : Number(raw))
  const common = { value, disabled, "aria-label": label, onChange: change }
  switch (field.type) {
    case "date":
      return <DateField {...common} empty={field.placeholder} min={field.min || undefined} max={field.max || undefined} />
    case "datetime-local":
      return <DateTimeField {...common} min={field.min || undefined} max={field.max || undefined} />
    case "time":
      return <TimeField {...common} labels={pickerLabels("", t)} />
    case "color":
      return <HexColorField {...common} />
    case "range":
      return (
        <>
          <Slider
            value={[Number(value)]}
            min={bound(field.min) ?? 0}
            max={bound(field.max) ?? 100}
            step={bound(field.step) || 1}
            disabled={disabled}
            thumbLabel={label}
            onValueChange={(next) => change(String(typeof next === "number" ? next : next[0]))}
          />
          <span className="bbx-control__value">{value}</span>
        </>
      )
    default:
      return (
        <NumberStepper
          {...common}
          min={bound(field.min)}
          max={bound(field.max)}
          step={bound(field.step) || 1}
          placeholder={field.placeholder || undefined}
        />
      )
  }
}

/** Puts the players and controls of the site in the HTML of a sheet, again each time it changes. */
export function BbxControls({
  root,
  html,
  locale,
}: {
  root: RefObject<HTMLElement | null>
  html: string
  locale?: string
}): ReactNode {
  const [slots, setSlots] = useState<Slot[]>([])

  useIsomorphicLayoutEffect(() => {
    setSlots(root.current ? mountSlots(root.current) : [])
  }, [html, root])

  return slots.map(({ host, field, url }, index) =>
    createPortal(
      field ? (
        <PortalContainerContext.Provider value={host.closest("dialog")}>
          <FieldControl field={field} locale={locale} />
        </PortalContainerContext.Provider>
      ) : (
        <AudioPlayer url={url} lng={locale} />
      ),
      host,
      String(index),
    ),
  )
}
