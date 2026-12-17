"use client"

import { useEffect, useState } from "react"
import { cn, type ClassValue } from "../lib/cn"
import { Input } from "./input"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

const HEX = /^#[0-9a-fA-F]{6}$/

export interface HexColorFieldProps {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: ClassValue
  "aria-label"?: string
}

/** Compact swatch + popover picker for a single #rrggbb color. */
export function HexColorField({
  value,
  onChange,
  disabled,
  className,
  "aria-label": ariaLabel,
}: HexColorFieldProps) {
  const safe = HEX.test(value ?? "") ? value : "#71717a"
  const [draft, setDraft] = useState(safe)

  useEffect(() => {
    setDraft(safe)
  }, [safe])

  function commit(raw: string) {
    const next = raw.startsWith("#") ? raw : `#${raw}`
    if (HEX.test(next)) onChange(next.toLowerCase())
    else setDraft(safe)
  }

  return (
    <span className={cn("hex-color", className)}>
      <Popover>
        <PopoverTrigger
          type="button"
          disabled={disabled}
          aria-label={ariaLabel ?? "Color"}
          className="hex-color__swatch"
          style={{ background: safe }}
        />
        <PopoverContent className="hex-color__popover">
          <input
            type="color"
            className="hex-color__picker"
            value={safe}
            disabled={disabled}
            aria-label={ariaLabel ?? "Color picker"}
            onChange={(event) => commit(event.target.value)}
          />
          <Input
            className="hex-color__input"
            value={draft}
            disabled={disabled}
            aria-label={ariaLabel ?? "Hex color"}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => commit(draft)}
            onKeyDown={(event) => {
              if (event.key === "Enter") commit(draft)
            }}
          />
        </PopoverContent>
      </Popover>
    </span>
  )
}
