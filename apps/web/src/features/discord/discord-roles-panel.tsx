"use client"

import { Badge, Button, HexColorField, IconButton, Input, Panel, Switch, Text } from "@osutourney/ui"
import { IconTrash } from "@tabler/icons-react"
import { EntitySelect } from "@/components/entity-select"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  colorToHex,
  discordRoleGroup,
  hexToColor,
  isCustomDiscordKey,
  isRequiredDiscordRole,
  newDiscordKey,
  type DiscordSetupRole,
  type EditionDiscordSetup,
} from "@/lib/discord-setup"

const GROUPS = ["staff", "players", "custom"] as const
const NEW = "new"

export function DiscordRolesPanel({
  value,
  onChange,
  liveRoles,
}: {
  value: EditionDiscordSetup
  onChange: (next: EditionDiscordSetup) => void
  liveRoles: Array<{ id: string; name: string }>
}) {
  const { t } = useSiteI18n()
  const roles = value.roles ?? []

  const update = (key: string, patch: Partial<DiscordSetupRole>) =>
    onChange({ ...value, roles: roles.map((role) => (role.key === key ? { ...role, ...patch } : role)) })

  const add = () =>
    onChange({
      ...value,
      roles: [
        ...roles,
        { key: newDiscordKey(), name: t("dashboard:discordSetup.newRoleName"), color: 0x95a5a6, enabled: true, mode: "create" },
      ],
    })

  return (
    <Panel>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:discordSetup.rolesTitle")}</Text>
        <Text muted>{t("dashboard:discordSetup.rolesHint")}</Text>
      </Panel.Header>
      <Panel.Body>
        <div className="discord-setup">
          {GROUPS.map((group) => (
            <div key={group} className="discord-setup__group">
              <div className="discord-setup__group-head">
                <Text style={{ fontWeight: 600 }}>{t(`dashboard:discordSetup.groups.${group}`)}</Text>
                {group === "custom" ? (
                  <Button size="sm" variant="outline" onClick={add}>
                    {t("dashboard:discordSetup.addRole")}
                  </Button>
                ) : null}
              </div>
              {group === "custom" && !roles.some((role) => discordRoleGroup(role.key) === "custom") ? (
                <Text muted>{t("dashboard:discordSetup.customRolesHint")}</Text>
              ) : null}
              {roles
                .filter((role) => discordRoleGroup(role.key) === group)
                .map((role) => {
                  const required = isRequiredDiscordRole(role.key)
                  return (
                    <div key={role.key} className={role.enabled ? "discord-setup__row" : "discord-setup__row is-off"}>
                      <Switch
                        checked={role.enabled}
                        disabled={required}
                        aria-label={t("dashboard:discordSetup.useRole", { name: role.name })}
                        onCheckedChange={(enabled) => update(role.key, { enabled })}
                      />
                      <HexColorField
                        value={colorToHex(role.color)}
                        disabled={!role.enabled}
                        aria-label={t("dashboard:discordSetup.roleColor", { name: role.name })}
                        onChange={(hex) => update(role.key, { color: hexToColor(hex) })}
                      />
                      <Input
                        className="discord-setup__name"
                        value={role.name}
                        maxLength={100}
                        disabled={!role.enabled}
                        aria-label={t("dashboard:discordSetup.roleName")}
                        onChange={(event) => update(role.key, { name: event.target.value })}
                      />
                      {required ? <Badge variant="secondary">{t("dashboard:discordSetup.required")}</Badge> : null}
                      <EntitySelect
                        className="discord-setup__select"
                        value={role.discordRoleId ?? NEW}
                        disabled={!role.enabled}
                        aria-label={t("dashboard:discordSetup.discordRole", { name: role.name })}
                        onValueChange={(next) =>
                          update(role.key, next && next !== NEW
                            ? { mode: "link", discordRoleId: next }
                            : { mode: "create", discordRoleId: undefined })
                        }
                        options={[
                          { value: NEW, label: t("dashboard:discordSetup.createRole") },
                          ...liveRoles.map((live) => ({ value: live.id, label: live.name })),
                        ]}
                      />
                      {isCustomDiscordKey(role.key) ? (
                        <IconButton
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t("dashboard:discordSetup.removeNamed", { name: role.name })}
                          onClick={() => onChange({ ...value, roles: roles.filter((row) => row.key !== role.key) })}
                        >
                          <IconTrash aria-hidden />
                        </IconButton>
                      ) : null}
                    </div>
                  )
                })}
            </div>
          ))}
        </div>
      </Panel.Body>
    </Panel>
  )
}
