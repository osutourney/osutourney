"use client"

import { wrapSelection } from "@osutourney/portal"
import { IconButton, Textarea, Toolbar } from "@osutourney/ui"
import {
  IconBold,
  IconCode,
  IconItalic,
  IconLink,
  IconStrikethrough,
  IconUnderline,
} from "@tabler/icons-react"
import { useRef, type KeyboardEvent } from "react"

type TFn = (key: string, vars?: Record<string, string | number>) => string

export function RichTextField({
  value,
  onChange,
  t,
  minRows = 3,
  placeholder,
}: {
  value: string
  onChange: (next: string) => void
  t: TFn
  minRows?: number
  placeholder?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  function applyWrap(before: string, after = before) {
    const el = ref.current
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    const next = wrapSelection(value, start, end, before, after)
    onChange(next.value)
    requestAnimationFrame(() => {
      const target = ref.current
      if (!target) return
      target.focus()
      target.setSelectionRange(next.selectionStart, next.selectionEnd)
    })
  }

  function applyLink() {
    const el = ref.current
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    const selected = value.slice(start, end) || t("dashboard:portal.richLinkLabel")
    const wrapped = `[${selected}](https://)`
    const next = `${value.slice(0, start)}${wrapped}${value.slice(end)}`
    onChange(next)
    requestAnimationFrame(() => {
      const target = ref.current
      if (!target) return
      target.focus()
      const hrefStart = start + selected.length + 3
      target.setSelectionRange(hrefStart, hrefStart + "https://".length)
    })
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const mod = event.metaKey || event.ctrlKey
    if (!mod) return
    const key = event.key.toLowerCase()
    if (key === "b") {
      event.preventDefault()
      applyWrap("**")
    } else if (key === "i") {
      event.preventDefault()
      applyWrap("*")
    } else if (key === "u") {
      event.preventDefault()
      applyWrap("__")
    }
  }

  return (
    <div className="portal-rich-field">
      <Toolbar className="portal-rich-field__toolbar">
        <IconButton
          size="icon-sm"
          variant="ghost"
          aria-label={t("dashboard:portal.richBold")}
          onClick={() => applyWrap("**")}
        >
          <IconBold aria-hidden />
        </IconButton>
        <IconButton
          size="icon-sm"
          variant="ghost"
          aria-label={t("dashboard:portal.richItalic")}
          onClick={() => applyWrap("*")}
        >
          <IconItalic aria-hidden />
        </IconButton>
        <IconButton
          size="icon-sm"
          variant="ghost"
          aria-label={t("dashboard:portal.richUnderline")}
          onClick={() => applyWrap("__")}
        >
          <IconUnderline aria-hidden />
        </IconButton>
        <IconButton
          size="icon-sm"
          variant="ghost"
          aria-label={t("dashboard:portal.richStrike")}
          onClick={() => applyWrap("~~")}
        >
          <IconStrikethrough aria-hidden />
        </IconButton>
        <IconButton
          size="icon-sm"
          variant="ghost"
          aria-label={t("dashboard:portal.richCode")}
          onClick={() => applyWrap("`")}
        >
          <IconCode aria-hidden />
        </IconButton>
        <IconButton
          size="icon-sm"
          variant="ghost"
          aria-label={t("dashboard:portal.richLink")}
          onClick={applyLink}
        >
          <IconLink aria-hidden />
        </IconButton>
      </Toolbar>
      <Textarea
        ref={ref}
        minRows={minRows}
        maxRows={16}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        className="portal-rich-field__input"
      />
    </div>
  )
}
