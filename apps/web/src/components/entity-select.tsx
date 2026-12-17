"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@osutourney/ui"
import { useState } from "react"

export type EntitySelectOption = {
  value: string
  label: string
  disabled?: boolean
}

export type EntitySelectFooterAction = {
  label: string
  onSelect: () => void
}

export function EntitySelect({
  value,
  onValueChange,
  options,
  placeholder = "Select…",
  disabled,
  size = "default",
  className,
  footerAction,
}: {
  value?: string | null
  onValueChange: (value: string | null) => void
  options: EntitySelectOption[]
  placeholder?: string
  disabled?: boolean
  size?: "sm" | "default"
  className?: string
  footerAction?: EntitySelectFooterAction
}) {
  const [open, setOpen] = useState(false)
  const selectedLabel =
    value == null ? null : (options.find((opt) => opt.value === value)?.label ?? null)

  return (
    <Select
      value={value ?? null}
      onValueChange={(next) => onValueChange(next ?? null)}
      disabled={disabled}
      open={open}
      onOpenChange={setOpen}
    >
      <SelectTrigger size={size} className={className}>
        {/* Always show option label in the closed trigger — never the raw value. */}
        <SelectValue placeholder={placeholder}>
          {selectedLabel ?? undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        footer={
          footerAction ? (
            <button
              type="button"
              className="select-footer__action"
              onClick={() => {
                setOpen(false)
                footerAction.onSelect()
              }}
            >
              {footerAction.label}
            </button>
          ) : null
        }
      >
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
