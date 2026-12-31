"use client"

import * as React from "react"
import { Autocomplete as AutocompletePrimitive } from "@base-ui/react/autocomplete"
import { IconSelector } from "@tabler/icons-react"
import { cn, type ClassValue } from "../lib/cn"
import { useUiLabels } from "../lib/ui-labels"
import { useUiPortalContainer } from "../lib/portal-container"

export type ComboboxOptionObject = {
  value: string
  label: string
  leading?: React.ReactNode
}

export type ComboboxOption = string | ComboboxOptionObject

export interface ComboboxProps {
  value: string
  onValueChange: (value: string) => void
  /** Suggestions shown while typing (filtered by the typed text). */
  options: readonly ComboboxOption[]
  placeholder?: string
  emptyText?: string
  disabled?: boolean
  /** Only values from `options` are committed; invalid text reverts on blur (selector behaviour). */
  strict?: boolean
  invalid?: boolean
  className?: ClassValue
  "aria-label"?: string
}

function optionLabel(option: ComboboxOption): string {
  return typeof option === "string" ? option : option.label
}

const QUERY_REASONS = new Set(["input-change", "input-clear", "clear-press"])

/**
 * Themed searchable input with a suggestion list (time zones, fonts…). Uses the same
 * trigger/popup tokens as `Select`, so it follows the tournament theme.
 * Opening the field lists every option; the list filters only after the query changes.
 */
export function Combobox({
  value,
  onValueChange,
  options,
  placeholder,
  emptyText,
  disabled,
  strict,
  invalid,
  className,
  "aria-label": ariaLabel,
}: ComboboxProps) {
  const uiLabels = useUiLabels()
  const [text, setText] = React.useState(value)
  const [open, setOpen] = React.useState(false)
  const [showAll, setShowAll] = React.useState(true)
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const labels = React.useMemo(() => options.map(optionLabel), [options])
  const byLabel = React.useMemo(() => {
    const map = new Map<string, ComboboxOption>()
    for (const option of options) map.set(optionLabel(option), option)
    return map
  }, [options])

  React.useEffect(() => {
    setText(value)
  }, [value])

  function commit(next: string) {
    setText(next)
    if (!strict || labels.includes(next)) onValueChange(next)
  }

  function revealList() {
    setShowAll(true)
    setOpen(true)
    queueMicrotask(() => inputRef.current?.select())
  }

  return (
    <AutocompletePrimitive.Root
      items={labels}
      value={text}
      open={open}
      openOnInputClick
      disabled={disabled}
      filteredItems={showAll ? labels : undefined}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setShowAll(true)
      }}
      onValueChange={(next, details) => {
        if (QUERY_REASONS.has(details.reason)) setShowAll(false)
        commit(next)
      }}
    >
      <div className={cn("combobox", className as ClassValue)} data-slot="combobox">
        <AutocompletePrimitive.Input
          ref={inputRef}
          data-slot="combobox-input"
          className="input combobox__input"
          placeholder={placeholder}
          aria-label={ariaLabel}
          autoComplete="off"
          aria-invalid={invalid || undefined}
          onBlur={() => {
            if (strict && !labels.includes(text)) setText(value)
          }}
        />
        <button
          type="button"
          className="combobox__chevron"
          tabIndex={-1}
          disabled={disabled}
          aria-label={placeholder ?? uiLabels.open}
          aria-expanded={open}
          onMouseDown={(event) => {
            event.preventDefault()
            if (disabled) return
            inputRef.current?.focus()
            if (open) {
              setOpen(false)
              return
            }
            revealList()
          }}
        >
          <IconSelector className="combobox__chevron-icon" />
        </button>
      </div>
      <AutocompletePrimitive.Portal container={useUiPortalContainer()}>
        <AutocompletePrimitive.Positioner sideOffset={4} className="overlay-positioner">
          <AutocompletePrimitive.Popup className="select-popup combobox__popup">
            <AutocompletePrimitive.Empty className="combobox__empty">{emptyText ?? uiLabels.noResults}</AutocompletePrimitive.Empty>
            <AutocompletePrimitive.List>
              {(item: string) => {
                const option = byLabel.get(item)
                const leading = option && typeof option !== "string" ? option.leading : null
                return (
                  <AutocompletePrimitive.Item key={item} value={item} className="select-item combobox__item">
                    {leading ? <span className="combobox__item-leading">{leading}</span> : null}
                    <span className="combobox__item-label">{item}</span>
                  </AutocompletePrimitive.Item>
                )
              }}
            </AutocompletePrimitive.List>
          </AutocompletePrimitive.Popup>
        </AutocompletePrimitive.Positioner>
      </AutocompletePrimitive.Portal>
    </AutocompletePrimitive.Root>
  )
}
