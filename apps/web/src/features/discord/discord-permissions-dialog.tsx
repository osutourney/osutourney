"use client"

import { Dialog, DialogContent, DialogHeader, DialogTitle, Stack, Switch, Text } from "@osutourney/ui"
import { EntitySelect } from "@/components/entity-select"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  channelPermissionFlags,
  DISCORD_PERMISSION_PRESETS,
  EVERYONE,
  toggleChannelPermission,
  type DiscordSetupChannel,
  type DiscordSetupRole,
} from "@/lib/discord-setup"

export function DiscordPermissionsDialog({
  channel,
  roles,
  onChange,
  onClose,
}: {
  channel: DiscordSetupChannel | null
  roles: DiscordSetupRole[]
  onChange: (next: DiscordSetupChannel) => void
  onClose: () => void
}) {
  const { t } = useSiteI18n()
  const rows = [
    { key: EVERYONE, name: t("dashboard:discordSetup.everyone") },
    ...roles.filter((role) => role.enabled),
  ]

  return (
    <Dialog open={channel !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            {t("dashboard:discordSetup.permissions")} · {channel ? `#${channel.name}` : ""}
          </DialogTitle>
        </DialogHeader>
        {channel ? (
          <Stack spacing="tight">
            <label className="discord-setup__toggle">
              <Switch
                checked={Boolean(channel.syncPermissions)}
                onCheckedChange={(syncPermissions) => onChange({ ...channel, syncPermissions })}
              />
              <span>{t("dashboard:discordSetup.syncPermissions")}</span>
            </label>
            <Text muted>
              {t(channel.syncPermissions ? "dashboard:discordSetup.syncOnHint" : "dashboard:discordSetup.syncOffHint")}
            </Text>
            <EntitySelect
              value={channel.permissionPreset}
              disabled={!channel.syncPermissions}
              aria-label={t("dashboard:discordSetup.preset")}
              onValueChange={(next) =>
                onChange({ ...channel, permissionPreset: next ?? "public_chat", rolePermissions: {} })
              }
              options={DISCORD_PERMISSION_PRESETS.map((preset) => ({
                value: preset,
                label: t(`dashboard:discordSetup.presets.${preset}`),
              }))}
            />
            {rows.map((role) => {
              const flags = channelPermissionFlags(channel, role.key)
              return (
                <div key={role.key} className="discord-setup__permission">
                  <Text>{role.name}</Text>
                  {(["view", "send"] as const).map((field) => (
                    <label key={field} className="discord-setup__toggle">
                      <Switch
                        checked={flags[field]}
                        disabled={!channel.syncPermissions}
                        aria-label={`${role.name}: ${t(`dashboard:discordSetup.${field}`)}`}
                        onCheckedChange={() => onChange(toggleChannelPermission(channel, role.key, field))}
                      />
                      <span>{t(`dashboard:discordSetup.${field}`)}</span>
                    </label>
                  ))}
                </div>
              )
            })}
          </Stack>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
