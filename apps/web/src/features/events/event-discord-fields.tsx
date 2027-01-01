"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { eventDiscordTargets } from "./api"

const NONE = "none"

/** Channel where the event is announced and the role mentioned there; hidden without a server. */
export function EventDiscordFields({
  editionId,
  channelId,
  roleId,
  onChannel,
  onRole,
}: {
  editionId: string
  channelId: string | null
  roleId: string | null
  onChannel: (next: string | null) => void
  onRole: (next: string | null) => void
}) {
  const { t } = useSiteI18n()
  const targets = useQuery({
    queryKey: ["event-discord-targets", editionId],
    queryFn: () => eventDiscordTargets(editionId),
    staleTime: 60_000,
  })
  if (!targets.data?.channels.length) return null

  const picker = (
    label: string,
    hint: string,
    rows: { id: string; name: string }[],
    value: string | null,
    onChange: (next: string | null) => void,
  ) => {
    const items = [
      { value: NONE, label: t("dashboard:events.none") },
      ...rows.map((row) => ({ value: row.id, label: row.name })),
    ]
    return (
      <FormField label={label} description={hint}>
        <Select
          items={items}
          value={value ?? NONE}
          onValueChange={(next) => onChange(next === NONE ? null : String(next))}
        >
          <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
          <SelectContent>
            {items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </FormField>
    )
  }

  return (
    <>
      {picker(t("dashboard:events.channel"), t("dashboard:events.channelHint"), targets.data.channels, channelId, onChannel)}
      {channelId
        ? picker(t("dashboard:events.role"), t("dashboard:events.roleHint"), targets.data.roles, roleId, onRole)
        : null}
    </>
  )
}
