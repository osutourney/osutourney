"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@osutourney/ui"
import { useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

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
  placeholder,
  disabled,
  size = "default",
  className,
  footerAction,
  "aria-label": ariaLabel,
}: {
  value?: string | null
  onValueChange: (value: string | null) => void
  options: EntitySelectOption[]
  placeholder?: string
  disabled?: boolean
  size?: "sm" | "default"
  className?: string
  footerAction?: EntitySelectFooterAction
  "aria-label"?: string
}) {
  const { t } = useSiteI18n()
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
      <SelectTrigger size={size} className={className} aria-label={ariaLabel}>
        {/* Always show option label in the closed trigger — never the raw value. */}
        <SelectValue placeholder={placeholder ?? t("dashboard:common.select")}>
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
