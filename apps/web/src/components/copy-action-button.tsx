"use client"

import { Button, cn } from "@osutourney/ui"
import { IconCheck, IconCopy } from "@tabler/icons-react"
import { useEffect, useState, type ReactNode } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type ButtonVariant = "default" | "outline" | "ghost" | "secondary" | "destructive"

/**
 * Compact copy control: short label / icon only — never dumps the raw command text.
 */
export function CopyActionButton({
  text,
  label,
  copiedLabel,
  title,
  icon,
  variant = "outline",
  size = "sm",
  className,
  disabled,
}: {
  text: string
  label: ReactNode
  copiedLabel?: ReactNode
  /** Toast title + accessible name. */
  title?: string
  icon?: ReactNode
  variant?: ButtonVariant
  size?: "sm" | "xs"
  className?: string
  disabled?: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copy() {
    if (!text) return
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      notify.error(t("dashboard:referee.copyUnavailable"))
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      if (title) notify.success(t("dashboard:referee.copied", { title }))
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      className={cn("copy-action-btn", className)}
      disabled={disabled || !text}
      title={title}
      aria-label={title ?? (typeof label === "string" ? label : undefined)}
      onClick={() => void copy()}
    >
      {copied ? (
        <IconCheck size={14} aria-hidden />
      ) : (
        (icon ?? <IconCopy size={14} aria-hidden />)
      )}
      <span>{copied ? (copiedLabel ?? t("dashboard:common.copied")) : label}</span>
    </Button>
  )
}
