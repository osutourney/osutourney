"use client"

import {
  Button,
  buttonVariants,
  DEFAULT_SLOT_PREFIX_COLORS,
  HexColorField,
  Input,
  Panel,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SlotChip,
  SLOT_PREFIXES,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconPlus } from "@tabler/icons-react"
import { useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

const PREFIX_PATTERN = /^[A-Z][A-Z0-9]{0,7}$/

/**
 * Editable catalog of slot colors: one chip per prefix and a "+" to add a custom prefix. The
 * same map is consumed by mappools and team sheets so a slot always has one recognizable color.
 */
export function SlotColorsEditor({
  value,
  onChange,
  disabled,
  showHint = true,
}: {
  value: Record<string, string>
  onChange: (next: Record<string, string>) => void
  disabled?: boolean
  /** Inline explanation; off when the surrounding section already has it in its "?". */
  showHint?: boolean
}) {
  const { t } = useSiteI18n()
  const colors = useMemo(() => ({ ...DEFAULT_SLOT_PREFIX_COLORS, ...value }), [value])
  const prefixes = useMemo(() => {
    const known = new Set<string>(SLOT_PREFIXES)
    return [...SLOT_PREFIXES, ...Object.keys(colors).filter((key) => !known.has(key)).sort()]
  }, [colors])
  const [draftPrefix, setDraftPrefix] = useState("")
  const [open, setOpen] = useState(false)
  const normalized = draftPrefix.trim().toUpperCase()
  const valid = PREFIX_PATTERN.test(normalized) && !(normalized in colors)

  return (
    <Stack spacing="tight">
      {showHint ? <Text muted>{t("dashboard:settings.slotColorsHint")}</Text> : null}
      <div className="settings-slot-chips">
        {prefixes.map((prefix) => (
          <div key={prefix} className="settings-slot-chip">
            <HexColorField
              value={colors[prefix] ?? "#71717a"}
              disabled={disabled}
              aria-label={t("dashboard:settings.slotColorFor", { prefix })}
              onChange={(color) => onChange({ ...colors, [prefix]: color })}
            />
            <SlotChip slot={prefix} colors={colors} />
          </div>
        ))}
        {!disabled ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              type="button"
              className={buttonVariants({ variant: "outline", size: "icon" })}
              aria-label={t("dashboard:settings.slotColorAdd")}
            >
              <IconPlus size={16} />
            </PopoverTrigger>
            <PopoverContent align="start" className="datetime-field__popover">
              <FormField
                label={t("dashboard:settings.slotColorPrefix")}
                description={t("dashboard:settings.slotColorPrefixHint")}
              >
                <Input
                  value={draftPrefix}
                  maxLength={8}
                  placeholder="HDHR"
                  onChange={(e) => setDraftPrefix(e.target.value)}
                />
              </FormField>
              <Button
                size="sm"
                disabled={!valid}
                onClick={() => {
                  onChange({ ...colors, [normalized]: "#71717a" })
                  setDraftPrefix("")
                  setOpen(false)
                }}
              >
                {t("dashboard:settings.slotColorAdd")}
              </Button>
            </PopoverContent>
          </Popover>
        ) : null}
      </div>
      {!disabled ? (
        <Toolbar>
          <Button size="sm" variant="ghost" onClick={() => onChange({ ...DEFAULT_SLOT_PREFIX_COLORS })}>
            {t("dashboard:settings.restoreSlotColors")}
          </Button>
        </Toolbar>
      ) : null}
    </Stack>
  )
}

/** Read-only summary used in places where the palette is configured elsewhere. */
export function SlotColorsSummary({ value }: { value: Record<string, string> }) {
  const colors = useMemo(() => ({ ...DEFAULT_SLOT_PREFIX_COLORS, ...value }), [value])
  return (
    <Panel variant="muted" tight>
      <Panel.Body>
        <div className="settings-color-grid settings-color-grid--compact">
          {SLOT_PREFIXES.map((prefix) => (
            <SlotChip key={prefix} slot={`${prefix}1`} colors={colors} size="xs" />
          ))}
        </div>
      </Panel.Body>
    </Panel>
  )
}
