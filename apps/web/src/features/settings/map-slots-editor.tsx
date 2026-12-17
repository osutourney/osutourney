"use client"

import { Button, IconButton, Input, SlotChip, Stack, Text, Toolbar } from "@osutourney/ui"
import { IconTrash } from "@tabler/icons-react"
import { useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Small editable list of slot prefixes (e.g. NM1, HD2) with live previews. */
export function MapSlotsEditor({
  value,
  onChange,
  colors,
  disabled,
}: {
  value: string[]
  onChange: (next: string[]) => void
  colors?: Record<string, string>
  disabled?: boolean
}) {
  const { t } = useSiteI18n()
  const [draft, setDraft] = useState("")

  function add() {
    const slot = draft.trim().toUpperCase()
    if (!slot || value.includes(slot)) return
    onChange([...value, slot])
    setDraft("")
  }

  return (
    <Stack spacing="tight">
      {value.map((slot, index) => (
        <Toolbar key={`${slot}:${index}`}>
          <SlotChip slot={slot} colors={colors} />
          <Input
            value={slot}
            disabled={disabled}
            onChange={(event) => {
              const next = [...value]
              next[index] = event.target.value.trim().toUpperCase()
              onChange(next)
            }}
          />
          {!disabled ? (
            <IconButton
              size="icon-sm"
              variant="ghost"
              aria-label={t("dashboard:common.remove")}
              onClick={() => onChange(value.filter((_, i) => i !== index))}
            >
              <IconTrash aria-hidden />
            </IconButton>
          ) : null}
        </Toolbar>
      ))}
      {!disabled ? (
        <Toolbar>
          <Input
            value={draft}
            placeholder={t("dashboard:sheets.addSlot")}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                add()
              }
            }}
          />
          <Button size="sm" variant="outline" disabled={!draft.trim()} onClick={add}>
            {t("dashboard:common.add")}
          </Button>
        </Toolbar>
      ) : null}
      {value.length === 0 ? <Text muted>{t("dashboard:common.empty")}</Text> : null}
    </Stack>
  )
}
