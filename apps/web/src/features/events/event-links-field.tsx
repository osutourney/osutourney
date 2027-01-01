"use client"

import {
  eventColorSchema, eventIconSchema, eventLinkIcon, type EventColor, type EventIcon, type EventLink,
} from "@osutourney/contracts/events"
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@osutourney/ui"
import { IconPlus, IconX } from "@tabler/icons-react"
import { IconAction } from "@/components/icon-action"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EVENT_ICONS } from "./event-icons"

const AUTO = "auto"

/** Links of an event, each with its text and, if wanted, its own icon and color. */
export function EventLinksField({ value, onChange }: { value: EventLink[]; onChange: (next: EventLink[]) => void }) {
  const { t } = useSiteI18n()
  const edit = (index: number, patch: Partial<EventLink>) =>
    onChange(value.map((link, at) => (at === index ? { ...link, ...patch } : link)))
  const icons = [
    { value: AUTO, label: t("dashboard:events.auto") },
    ...eventIconSchema.options.map((icon) => ({ value: icon, label: t(`dashboard:events.icons.${icon}`) })),
  ]
  const colors = [
    { value: AUTO, label: t("dashboard:events.auto") },
    ...eventColorSchema.options.map((color) => ({ value: color, label: t(`dashboard:events.colors.${color}`) })),
  ]
  return (
    <fieldset className="event-links">
      <legend>{t("dashboard:events.links")}</legend>
      {value.map((link, index) => {
        const Icon = EVENT_ICONS[link.icon ?? eventLinkIcon(link.url)]
        return (
          <div key={index} className="event-links__row" data-accent={link.color ?? undefined}>
            <span className="event-links__icon" aria-hidden><Icon size={16} /></span>
            <Input
              type="url"
              value={link.url}
              placeholder="https://"
              aria-label={`${t("dashboard:events.url")} ${index + 1}`}
              onChange={(e) => edit(index, { url: e.target.value })}
            />
            <Input
              value={link.label}
              maxLength={60}
              placeholder={t("dashboard:events.linkLabel")}
              aria-label={`${t("dashboard:events.linkLabel")} ${index + 1}`}
              onChange={(e) => edit(index, { label: e.target.value })}
            />
            <Select
              items={icons}
              value={link.icon ?? AUTO}
              onValueChange={(next) => edit(index, { icon: next === AUTO ? null : (next as EventIcon) })}
            >
              <SelectTrigger size="sm" aria-label={t("dashboard:events.icon")}><SelectValue /></SelectTrigger>
              <SelectContent>
                {icons.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select
              items={colors}
              value={link.color ?? AUTO}
              onValueChange={(next) => edit(index, { color: next === AUTO ? null : (next as EventColor) })}
            >
              <SelectTrigger size="sm" aria-label={t("dashboard:events.color")}><SelectValue /></SelectTrigger>
              <SelectContent>
                {colors.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <IconAction
              label={t("dashboard:matches.meta.removeLink")}
              onClick={() => onChange(value.filter((_, at) => at !== index))}
            >
              <IconX size={14} />
            </IconAction>
          </div>
        )
      })}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={value.length >= 10}
        onClick={() => onChange([...value, { url: "", label: "" }])}
      >
        <IconPlus size={14} aria-hidden />
        {t("dashboard:matches.meta.addLink")}
      </Button>
    </fieldset>
  )
}
