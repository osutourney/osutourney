"use client"

import { Badge, Button, Input, Text } from "@osutourney/ui"
import { IconPlus, IconX } from "@tabler/icons-react"
import { IconAction } from "@/components/icon-action"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./link-list-field.css"

/** The links worth saving: trimmed, without the rows left empty. */
export const cleanLinks = (links: string[]) => links.map((link) => link.trim()).filter(Boolean)

/** Several links of one thing, in the order they were added. */
export function LinkListField({
  label,
  description,
  placeholder,
  currentLabel,
  value,
  onChange,
}: {
  label: string
  description?: string
  placeholder?: string
  /** Marks the last link, which is the one the public sees. */
  currentLabel?: string
  value: string[]
  onChange: (next: string[]) => void
}) {
  const { t } = useSiteI18n()
  const rows = value.length > 0 ? value : [""]
  return (
    <fieldset className="link-list-field">
      <legend>{label}</legend>
      {description ? <Text muted>{description}</Text> : null}
      {rows.map((link, index) => (
        <div key={index} className="link-list-field__row">
          <Input
            type="url"
            value={link}
            placeholder={placeholder}
            aria-label={`${label} ${index + 1}`}
            onChange={(e) => onChange(rows.map((old, at) => (at === index ? e.target.value : old)))}
          />
          {currentLabel && rows.length > 1 && index === rows.length - 1 ? <Badge>{currentLabel}</Badge> : null}
          {value.length > 0 ? (
            <IconAction
              label={t("dashboard:matches.meta.removeLink")}
              onClick={() => onChange(rows.filter((_, at) => at !== index))}
            >
              <IconX size={14} />
            </IconAction>
          ) : null}
        </div>
      ))}
      <Button
        size="sm"
        variant="ghost"
        disabled={rows.length >= 10 || !rows.at(-1)?.trim()}
        onClick={() => onChange([...rows, ""])}
      >
        <IconPlus size={14} aria-hidden />
        {t("dashboard:matches.meta.addLink")}
      </Button>
    </fieldset>
  )
}
