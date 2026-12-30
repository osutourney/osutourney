"use client"

import { IconCopy } from "@tabler/icons-react"
import { IconButton, Stack, Text, Textarea, Toolbar } from "@osutourney/ui"
import { useEffect, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Generated text with a copy button. When `editable`, staff can tweak before copying. */
export function CopyBlock({
  title,
  text,
  hint,
  editable = false,
}: {
  title: string
  text: string
  hint?: string
  editable?: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [draft, setDraft] = useState(text)
  useEffect(() => {
    if (editable) setDraft(text)
  }, [editable, text])

  const value = editable ? draft : text

  async function copy() {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      notify.error(t("dashboard:referee.copyUnavailable"))
      return
    }
    try {
      await navigator.clipboard.writeText(value)
      notify.success(t("dashboard:referee.copied", { title }))
    } catch (e) {
      notify.error(e)
    }
  }

  return (
    <Stack spacing="tight" className="copy-block">
      <Toolbar between className="copy-block__head">
        <Text style={{ fontWeight: 600 }}>{title}</Text>
        <IconButton
          variant="ghost"
          disabled={!value}
          aria-label={t("dashboard:referee.copy")}
          onClick={() => void copy()}
        >
          <IconCopy aria-hidden />
        </IconButton>
      </Toolbar>
      {hint ? <Text muted>{hint}</Text> : null}
      <Textarea
        readOnly={!editable}
        rows={Math.min(8, Math.max(2, value.split("\n").length))}
        value={value}
        onChange={editable ? (e) => setDraft(e.target.value) : undefined}
      />
    </Stack>
  )
}
