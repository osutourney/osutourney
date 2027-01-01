"use client"

import type { BbxOfficialProps } from "@bbxlang/react"
import { HexColorField, NumberStepper, PortalContainerContext, Slider, TimeField } from "@osutourney/ui"
import { useContext, useEffect, useRef, useState } from "react"
import { DateField, DateTimeField, pickerLabels } from "@/components/datetime-range-field"
import { EntitySelect } from "@/components/entity-select"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SheetContext } from "./sheet-context"

export type SheetFieldProps = Omit<BbxOfficialProps<"field">, "html"> & { html?: BbxOfficialProps<"field">["html"] }

/** Fields whose native control opens a picker or list of the browser, or draws its own widget. */
const PICKERS = new Set(["select", "date", "datetime-local", "time", "color", "number", "range"])
export const isPicker = (field: SheetFieldProps) => PICKERS.has(field.type ?? "text")

/** Typing or dragging gives many values: the sheet hears the one it settles on. */
export const SETTLE_MS = 250
const SETTLING = new Set(["number", "range", "color"])
export const settles = (field: SheetFieldProps) => SETTLING.has(field.type ?? "text")

const text = (value: unknown) => (value === undefined || value === null ? "" : String(value))

function chosenValues(value: unknown, many: boolean) {
  if (Array.isArray(value)) return value.map(String)
  if (many) return text(value).split(",").map((item) => item.trim())
  return [text(value)]
}

/** The value a field starts with: what its native control would have. */
export function startValue({ type, value, options = [], placeholder }: SheetFieldProps): string {
  const start = text(value)
  if (type !== "select" || options.some((option) => option.value === start)) return start
  return placeholder === undefined ? (options[0]?.value ?? "") : ""
}

/** Control of the site for a field that is a list or a picker. */
export function PickerControl({
  field,
  value,
  size,
  onChange,
}: {
  field: SheetFieldProps
  value: string
  size?: "sm"
  onChange: (value: string) => void
}) {
  const { locale } = useContext(SheetContext)
  const { t } = useSiteI18n(locale)
  const { type, label, placeholder, disabled, min, max, step } = field
  const common = { value, disabled, "aria-label": label, onChange }
  const limits = { min: min === undefined ? undefined : String(min), max: max === undefined ? undefined : String(max) }

  switch (type as string) {
    case "select": {
      const options = field.options ?? []
      return (
        <EntitySelect
          value={value}
          options={placeholder === undefined ? options : [{ value: "", label: placeholder }, ...options]}
          disabled={disabled}
          size={size}
          aria-label={label}
          onValueChange={(next) => onChange(next ?? "")}
        />
      )
    }
    case "date":
      return <DateField {...common} empty={placeholder ?? ""} {...limits} />
    case "datetime-local":
      return <DateTimeField {...common} {...limits} />
    case "time":
      return <TimeField {...common} labels={pickerLabels("", t)} />
    case "color":
      return <HexColorField {...common} />
    case "range":
      return (
        <>
          <Slider
            value={[Number(value)]}
            min={min ?? 0}
            max={max ?? 100}
            step={step || 1}
            disabled={disabled}
            thumbLabel={label}
            onValueChange={(next) => onChange(String(typeof next === "number" ? next : next[0]))}
          />
          <span className="bbx-control__value">{value}</span>
        </>
      )
    default:
      return <NumberStepper {...common} min={min} max={max} step={step || 1} placeholder={placeholder} />
  }
}

/** A picker beside its native field, which is out of sight: it keeps the value and tells the sheet its changes. */
function PickerField({ field }: { field: SheetFieldProps }) {
  const { type, name, options = [], placeholder, required, disabled, min, max, step, action } = field
  const start = startValue(field)
  const native = useRef<HTMLInputElement & HTMLSelectElement>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [value, setValue] = useState(start)
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    const input = native.current
    if (!input) return
    input.value = start
    // The browser has a value for an empty color or range.
    setValue(input.value)
    const { form } = input
    // Fields go back to their first value after the event.
    const onReset = () => window.setTimeout(() => setValue(input.value))
    form?.addEventListener("reset", onReset)
    return () => {
      form?.removeEventListener("reset", onReset)
      clearTimeout(settling.current)
    }
  }, [start])

  const change = (next: string) => {
    const input = native.current
    if (!input) return
    input.value = next
    // As typed: the native field is empty while a number is not finished ("1.").
    setValue(next)
    const announce = () => input.dispatchEvent(new Event("change", { bubbles: true }))
    clearTimeout(settling.current)
    if (settles(field)) settling.current = setTimeout(announce, SETTLE_MS)
    else announce()
  }

  const attrs = {
    ref: native,
    name,
    required,
    disabled,
    defaultValue: start,
    "data-bbx-action": action,
    className: "bbx-native",
    tabIndex: -1,
    "aria-hidden": true,
    // Its label and the browser's validation focus the native field.
    onFocus: () => host?.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled)")?.focus(),
  }
  return (
    <>
      {type === "select" ? (
        <select {...attrs}>
          {placeholder === undefined ? null : <option value="">{placeholder}</option>}
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      ) : (
        // A click on its label would open the browser's color picker.
        <input {...attrs} type={type} min={min} max={max} step={step} onClick={(event) => event.preventDefault()} />
      )}
      <span ref={setHost} className="bbx-control">
        <PortalContainerContext.Provider value={host?.closest("dialog") ?? null}>
          <PickerControl field={field} value={value} onChange={change} />
        </PortalContainerContext.Provider>
      </span>
    </>
  )
}

/** What a field says under it: what is wrong, else its help. */
function Note({ field }: { field: SheetFieldProps }) {
  if (field.error) return <span className="bbx-field__error">{field.error}</span>
  return field.help ? <span className="bbx-field__help">{field.help}</span> : null
}

/** `[field]` of a sheet: the markup of bbxlang, with the lists and pickers of the site. */
export function SheetField({ html, ...field }: SheetFieldProps) {
  const { type = "text", name, label, placeholder, value, options = [], required, disabled, rows, action } = field
  const shared = { name, required, disabled, "data-bbx-action": action, "aria-invalid": field.error ? true : undefined }

  if (type === "hidden") return <input type="hidden" name={name} value={text(value)} disabled={disabled} />
  if (type === "checkbox" || type === "switch") {
    return (
      <label {...html}>
        <input
          {...shared}
          type="checkbox"
          role={type === "switch" ? "switch" : undefined}
          defaultChecked={Boolean(value) && value !== "false"}
        />
        {label === undefined ? null : <span className="bbx-field__label">{label}</span>}
        <Note field={field} />
      </label>
    )
  }
  // A native multiple list cannot be styled: several of a list are chips, as checkboxes are.
  const several = type === "select" && Boolean(field.multiple)
  if (type === "radio" || type === "checkboxes" || several) {
    const many = type === "checkboxes" || several
    const chosen = chosenValues(value, many)
    const choices = options.map((option) => (
      <label key={option.value} className={many ? "bbx-field__chip" : "bbx-field__option"}>
        <input
          {...shared}
          // The browser would ask for every one of them.
          required={many ? undefined : required}
          type={many ? "checkbox" : "radio"}
          value={option.value}
          defaultChecked={chosen.includes(option.value)}
        />
        {option.label}
      </label>
    ))
    return (
      <fieldset {...html}>
        {label === undefined ? null : <legend className="bbx-field__label">{label}</legend>}
        {many ? <div className="bbx-field__chips">{choices}</div> : choices}
        <Note field={field} />
      </fieldset>
    )
  }
  const control = () => {
    if (isPicker(field)) return <PickerField field={field} />
    if (type === "textarea") {
      return <textarea {...shared} rows={rows} placeholder={placeholder} defaultValue={text(value)} />
    }
    if (type === "file") return <input {...shared} type="file" accept={field.accept} multiple={field.multiple} />
    return <input {...shared} type={type} placeholder={placeholder} defaultValue={text(value)} />
  }
  return (
    <label {...html}>
      {label === undefined ? null : <span className="bbx-field__label">{label}</span>}
      {control()}
      <Note field={field} />
    </label>
  )
}
