"use client"

import { Checkbox, Stack, Text } from "@osutourney/ui"
import { humanizeOptionLabel } from "@/features/ops/ops-rows"

export const STAFF_ROLE_VALUES = [
  "host",
  "co_host",
  "sponsor",
  "streamer",
  "caster",
  "referee",
  "screener",
  "playtester",
  "replayer",
  "mappooler",
  "mapper",
  "designer",
] as const

export function StaffRoleChecklist({
  value,
  onChange,
}: {
  value: string[]
  onChange: (next: string[]) => void
}) {
  return (
    <Stack spacing="tight">
      {STAFF_ROLE_VALUES.map((role) => {
        const checked = value.includes(role)
        return (
          <label key={role} className="discord-setup-editor__row" style={{ border: "none", padding: 0 }}>
            <Checkbox
              checked={checked}
              onCheckedChange={(next) => {
                if (next === true) onChange([...value, role])
                else onChange(value.filter((item) => item !== role))
              }}
            />
            <Text>{humanizeOptionLabel(role)}</Text>
          </label>
        )
      })}
    </Stack>
  )
}
