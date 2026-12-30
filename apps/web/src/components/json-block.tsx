"use client"

import { IconCheck, IconCopy } from "@tabler/icons-react"
import { cn, IconButton } from "@osutourney/ui"
import { useEffect, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./json-block.css"

function formatJson(value: unknown) {
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

/** Pretty-printed JSON with scroll + copy. */
export function JsonBlock({
  value,
  className,
}: {
  value: unknown
  className?: string
}) {
  const { t } = useSiteI18n()
  const [copied, setCopied] = useState(false)
  const text = formatJson(value)

  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(id)
  }, [copied])

  return (
    <div className={cn("json-block", className)}>
      <div className="json-block__toolbar">
        <IconButton
          type="button"
          variant="ghost"
          aria-label={copied ? t("dashboard:common.copied") : t("dashboard:common.copy")}
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => setCopied(true))
          }}
        >
          {copied ? <IconCheck aria-hidden /> : <IconCopy aria-hidden />}
        </IconButton>
      </div>
      <pre className="json-block__pre">{text}</pre>
    </div>
  )
}
