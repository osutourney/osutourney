"use client"

import { useRef, type KeyboardEvent, type ReactNode } from "react"
import { cn } from "../lib/cn"

export type SegmentedOption<T extends string> = {
  value: T
  label: string
  icon?: ReactNode
  disabled?: boolean
}

export type SegmentedProps<T extends string> = {
  value: T
  onValueChange: (value: T) => void
  options: SegmentedOption<T>[]
  /** Show only icons; the label becomes the tooltip and accessible name. */
  iconOnly?: boolean
  disabled?: boolean
  block?: boolean
  "aria-label": string
  className?: string
}

/**
 * Single-choice segmented control for 2–4 options. Use it instead of a select when every
 * option fits on one line: one click, and the current value is always visible.
 */
export function Segmented<T extends string>({
  value,
  onValueChange,
  options,
  iconOnly,
  disabled,
  block,
  "aria-label": ariaLabel,
  className,
}: SegmentedProps<T>) {
  const { refs, onKeyDown } = useRadioKeys(options, value, onValueChange)

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      className={cn(
        "segmented",
        iconOnly && "segmented--icons",
        block && "segmented--block",
        className,
      )}
      onKeyDown={onKeyDown}
    >
      {options.map((option, index) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={iconOnly ? option.label : undefined}
            title={iconOnly ? option.label : undefined}
            tabIndex={active ? 0 : -1}
            disabled={disabled || option.disabled}
            data-active={active ? "true" : undefined}
            className="segmented__item"
            onClick={() => onValueChange(option.value)}
          >
            {option.icon ? <span className="segmented__icon">{option.icon}</span> : null}
            {iconOnly ? null : <span className="segmented__label">{option.label}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** Arrow-key navigation shared by the radio-style pickers (skips disabled options). */
function useRadioKeys<T extends string>(
  options: Array<{ value: T; disabled?: boolean }>,
  value: T | null,
  onValueChange: (value: T) => void,
) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]
    const enabled = options.filter((option) => !option.disabled)
    if (!keys.includes(event.key) || !enabled.length) return
    event.preventDefault()
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown"
    const index = enabled.findIndex((option) => option.value === value)
    const next = enabled[(index + (forward ? 1 : -1) + enabled.length) % enabled.length]!
    onValueChange(next.value)
    refs.current[options.indexOf(next)]?.focus()
  }
  return { refs, onKeyDown }
}

export type OptionCard<T extends string> = {
  value: T
  title: string
  description?: string
  icon?: ReactNode
  disabled?: boolean
  /** Short reason shown instead of the description while disabled. */
  disabledReason?: string
}

/**
 * Big single-choice cards for the first step of a flow ("how do you want to take part?"):
 * icon, short title and one line. Pick one, then show only that path's form.
 */
export function OptionCards<T extends string>({
  value,
  onValueChange,
  options,
  "aria-label": ariaLabel,
  className,
}: {
  value: T | null
  onValueChange: (value: T) => void
  options: OptionCard<T>[]
  "aria-label": string
  className?: string
}) {
  const { refs, onKeyDown } = useRadioKeys(options, value, onValueChange)
  const focusable = value ?? options.find((option) => !option.disabled)?.value
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("option-cards", className)} onKeyDown={onKeyDown}>
      {options.map((option, index) => {
        const active = option.value === value
        const detail = option.disabled && option.disabledReason ? option.disabledReason : option.description
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={option.value === focusable ? 0 : -1}
            disabled={option.disabled}
            data-active={active ? "true" : undefined}
            className="option-cards__item"
            onClick={() => onValueChange(option.value)}
          >
            {option.icon ? <span className="option-cards__icon">{option.icon}</span> : null}
            <span className="option-cards__text">
              <span className="option-cards__title">{option.title}</span>
              {detail ? <span className="option-cards__description">{detail}</span> : null}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Joins several controls into one pill (e.g. style + weight + size). */
export function ControlGroup({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="group" className={cn("control-group", className)}>
      {children}
    </div>
  )
}

export type ChipToggleOption<T extends string> = { value: T; label: string; disabled?: boolean }

/** Multi-select chips (mods, tags): each chip toggles on its own. */
export function ChipToggles<T extends string>({
  value,
  onValueChange,
  options,
  disabled,
  "aria-label": ariaLabel,
  className,
}: {
  value: T[]
  onValueChange: (value: T[]) => void
  options: ChipToggleOption<T>[]
  disabled?: boolean
  "aria-label": string
  className?: string
}) {
  return (
    <div role="group" aria-label={ariaLabel} className={cn("chip-toggles", className)}>
      {options.map((option) => {
        const active = value.includes(option.value)
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={disabled || option.disabled}
            data-active={active ? "true" : undefined}
            className="chip-toggles__item"
            onClick={() =>
              onValueChange(active ? value.filter((item) => item !== option.value) : [...value, option.value])
            }
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
