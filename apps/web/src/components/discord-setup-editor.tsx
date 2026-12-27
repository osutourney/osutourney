"use client"

import { useMemo, useState } from "react"
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  HexColorField,
  IconButton,
  Input,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconArrowDown, IconArrowUp } from "@tabler/icons-react"
import { EntitySelect } from "@/components/entity-select"
import { EntityThumb } from "@/components/entity-thumb"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import {
  buildDefaultDiscordSetup,
  channelPermissionFlags,
  colorToHex,
  hexToColor,
  newDiscordCategoryId,
  toggleChannelPermission,
  type DiscordSetupChannel,
  type EditionDiscordSetup,
} from "@/lib/discord-setup"

const PRESETS = [
  "announcements", "mini_announcements", "rules", "schedule", "streams",
  "public_chat", "staff", "staff_rules", "referee", "streamers", "mappool",
  "results", "match_pings", "looking_for_team", "screenshots",
] as const

export type DiscordAssignedMember = {
  id: string
  name?: string | null
  avatar?: string | null
  roles?: string[] | null
}

export function DiscordSetupEditor({
  value,
  onChange,
  liveRoles = [],
  liveChannels = [],
  liveCategories = [],
  assignedMembers = [],
  disabled,
}: {
  value: EditionDiscordSetup
  onChange: (next: EditionDiscordSetup) => void
  liveRoles?: Array<{ id: string; name?: string; color?: string }>
  liveChannels?: Array<{ id: string; name?: string; parent_id?: string | null }>
  liveCategories?: Array<{ id: string; name?: string }>
  assignedMembers?: DiscordAssignedMember[]
  disabled?: boolean
}) {
  const { t } = useSiteI18n()
  const feedback = useFeedback()
  const [permissionsFor, setPermissionsFor] = useState<string | null>(null)
  const categories = value.categories ?? []
  const roles = useMemo(() => value.roles ?? [], [value.roles])
  const channels = value.channels ?? []

  function commit(next: EditionDiscordSetup) {
    const cleaned = { ...next } as EditionDiscordSetup & { category?: unknown }
    delete cleaned.category
    onChange(cleaned)
  }

  function updateRole(index: number, patch: Partial<(typeof roles)[number]>) {
    const all = [...(value.roles ?? [])]
    const targetIndex = all.findIndex((role) => role.key === roles[index]?.key)
    if (targetIndex < 0) return
    // Roles are always active on the server, same as the original manager.
    all[targetIndex] = { ...all[targetIndex]!, ...patch, enabled: true }
    commit({ ...value, roles: all })
  }

  function updateChannel(key: string, patch: Partial<DiscordSetupChannel>) {
    commit({
      ...value,
      channels: channels.map((channel) =>
        channel.key === key ? { ...channel, ...patch } : channel,
      ),
    })
  }

  function updateCategory(index: number, patch: Partial<(typeof categories)[number]>) {
    commit({
      ...value,
      categories: categories.map((category, i) => (i === index ? { ...category, ...patch } : category)),
    })
  }

  function addCategory() {
    commit({
      ...value,
      categories: [
        ...categories,
        { id: newDiscordCategoryId(), name: t("dashboard:discordSetup.newCategoryName", { n: categories.length + 1 }), order: categories.length },
      ],
    })
  }

  function removeCategory(index: number) {
    if (categories.length <= 1) return
    const removed = categories[index]
    if (!removed) return
    const remaining = categories
      .filter((_, i) => i !== index)
      .map((category, i) => ({ ...category, order: i }))
    commit({
      ...value,
      categories: remaining,
      channels: channels.map((channel) =>
        channel.categoryId === removed.id
          ? { ...channel, categoryId: remaining[0]?.id, enabled: false, order: 0 }
          : channel,
      ),
    })
  }

  function moveCategory(index: number, direction: -1 | 1) {
    const nextIndex = index + direction
    if (nextIndex < 0 || nextIndex >= categories.length) return
    const reordered = [...categories]
    const [item] = reordered.splice(index, 1)
    if (!item) return
    reordered.splice(nextIndex, 0, item)
    commit({ ...value, categories: reordered.map((category, i) => ({ ...category, order: i })) })
  }

  function channelsInCategory(categoryId: string) {
    return channels
      .filter((channel) => channel.enabled && channel.categoryId === categoryId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  }

  function enableChannel(key: string, categoryId?: string) {
    const target = categoryId ?? categories[0]?.id
    const siblings = channelsInCategory(target ?? "")
    updateChannel(key, {
      enabled: true,
      categoryId: target,
      order: siblings.length,
    })
  }

  function disableChannel(key: string) {
    updateChannel(key, { enabled: false, categoryId: undefined, order: 0 })
  }

  function moveChannel(channel: DiscordSetupChannel, direction: -1 | 1) {
    const siblings = channelsInCategory(channel.categoryId ?? "")
    const index = siblings.findIndex((row) => row.key === channel.key)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= siblings.length) return
    const reordered = [...siblings]
    const [moved] = reordered.splice(index, 1)
    if (!moved) return
    reordered.splice(nextIndex, 0, moved)
    const order = new Map(reordered.map((row, i) => [row.key, i]))
    commit({
      ...value,
      channels: channels.map((row) =>
        order.has(row.key) ? { ...row, order: order.get(row.key) } : row,
      ),
    })
  }

  const availableChannels = channels.filter((channel) => !channel.enabled)
  const permissionChannel = channels.find((channel) => channel.key === permissionsFor) ?? null
  const visibleRoles = useMemo(() => roles.filter((role) => role.name.trim()), [roles])
  const groupedMembers = useMemo(() => {
    const groups = new Map<string, DiscordAssignedMember[]>()
    for (const member of assignedMembers) {
      for (const key of member.roles ?? []) {
        groups.set(key, [...(groups.get(key) ?? []), member])
      }
    }
    return groups
  }, [assignedMembers])

  return (
    <div className="discord-setup-editor">
      <Toolbar>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onChange(buildDefaultDiscordSetup())}
        >
          {t("dashboard:discordSetup.reset")}
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={addCategory}>
          {t("dashboard:discordSetup.addCategory")}
        </Button>
        {value.lastError ? <Text className="toast--error">{value.lastError}</Text> : null}
      </Toolbar>

      <Panel>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:discordSetup.categoriesTitle")}</Text>
          <Text muted>{t("dashboard:discordSetup.categoriesHint")}</Text>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="loose">
            {categories.map((category, categoryIndex) => {
              const inCategory = channelsInCategory(category.id)
              return (
                <div key={category.id} className="discord-setup-editor__category">
                  <div className="discord-setup-editor__row">
                    <Input
                      value={category.name}
                      disabled={disabled}
                      aria-label={t("dashboard:discordSetup.categoryName")}
                      onChange={(event) => updateCategory(categoryIndex, { name: event.target.value })}
                    />
                    <EntitySelect
                      className="discord-setup-editor__select"
                      value={category.discordCategoryId ?? null}
                      disabled={disabled}
                      placeholder={t("dashboard:discordSetup.createCategory")}
                      onValueChange={(next) =>
                        updateCategory(categoryIndex, { discordCategoryId: next ?? undefined })
                      }
                      options={liveCategories.map((live) => ({
                        value: live.id,
                        label: live.name ?? live.id,
                      }))}
                    />
                    <IconButton
                      size="icon-sm"
                      variant="ghost"
                      disabled={disabled || categoryIndex === 0}
                      aria-label={t("dashboard:discordSetup.moveUp", { name: category.name })}
                      onClick={() => moveCategory(categoryIndex, -1)}
                    >
                      <IconArrowUp aria-hidden />
                    </IconButton>
                    <IconButton
                      size="icon-sm"
                      variant="ghost"
                      disabled={disabled || categoryIndex === categories.length - 1}
                      aria-label={t("dashboard:discordSetup.moveDown", { name: category.name })}
                      onClick={() => moveCategory(categoryIndex, 1)}
                    >
                      <IconArrowDown aria-hidden />
                    </IconButton>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={disabled || categories.length <= 1}
                      onClick={() => removeCategory(categoryIndex)}
                    >
                      {t("dashboard:discordSetup.remove")}
                    </Button>
                  </div>
                  <label className="discord-setup-editor__check">
                    <Checkbox
                      checked={Boolean(category.clearExistingChannels)}
                      disabled={disabled}
                      onCheckedChange={(checked) => {
                        if (checked !== true) {
                          updateCategory(categoryIndex, { clearExistingChannels: false })
                          return
                        }
                        void feedback
                          .confirm({
                            title: t("dashboard:discordSetup.clearCategoryTitle"),
                            description:
                              t("dashboard:discordSetup.clearCategoryBody"),
                            confirmLabel: t("dashboard:discordSetup.enableClear"),
                            destructive: true,
                          })
                          .then((ok) => {
                            if (ok) updateCategory(categoryIndex, { clearExistingChannels: true })
                          })
                      }}
                    />
                    <Text>{t("dashboard:discordSetup.clearCategory")}</Text>
                  </label>
                  <div className="discord-setup-editor__list">
                    {inCategory.map((channel) => (
                      <div key={channel.key} className="discord-setup-editor__row">
                        <span className="discord-setup-editor__meta" style={{ marginLeft: 0 }}>
                          {channel.channelKind === "forum" ? "▤" : "#"}
                        </span>
                        <Input
                          value={channel.name}
                          disabled={disabled}
                          aria-label={t("dashboard:discordSetup.channelName", { key: channel.key })}
                          onChange={(event) => updateChannel(channel.key, { name: event.target.value })}
                        />
                        <EntitySelect
                          className="discord-setup-editor__select"
                          value={channel.discordChannelId ?? null}
                          disabled={disabled}
                          placeholder={t("dashboard:discordSetup.createChannel")}
                          onValueChange={(next) =>
                            updateChannel(channel.key, { discordChannelId: next ?? undefined })
                          }
                          options={liveChannels.map((live) => ({
                            value: live.id,
                            label: live.name ?? live.id,
                          }))}
                        />
                        <IconButton
                          size="icon-sm"
                          variant="ghost"
                          disabled={disabled}
                          aria-label={t("dashboard:discordSetup.moveUp", { name: channel.name })}
                          onClick={() => moveChannel(channel, -1)}
                        >
                          <IconArrowUp aria-hidden />
                        </IconButton>
                        <IconButton
                          size="icon-sm"
                          variant="ghost"
                          disabled={disabled}
                          aria-label={t("dashboard:discordSetup.moveDown", { name: channel.name })}
                          onClick={() => moveChannel(channel, 1)}
                        >
                          <IconArrowDown aria-hidden />
                        </IconButton>
                        <Button size="sm" variant="outline" disabled={disabled} onClick={() => setPermissionsFor(channel.key)}>
                          {t("dashboard:discordSetup.permissions")}
                        </Button>
                        <Button size="sm" variant="destructive" disabled={disabled} onClick={() => disableChannel(channel.key)}>
                          {t("dashboard:discordSetup.remove")}
                        </Button>
                      </div>
                    ))}
                    {!inCategory.length ? <Text muted>{t("dashboard:discordSetup.noChannels")}</Text> : null}
                  </div>
                </div>
              )
            })}

            {availableChannels.length ? (
              <div className="discord-setup-editor__tray">
                <Text muted>{t("dashboard:discordSetup.availableChannels")}</Text>
                <div className="discord-setup-editor__tray-items">
                  {availableChannels.map((channel) => (
                    <Button
                      key={channel.key}
                      size="sm"
                      variant="outline"
                      disabled={disabled}
                      onClick={() => enableChannel(channel.key)}
                    >
                      + {channel.name}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
          </Stack>
        </Panel.Body>
      </Panel>

      <Panel>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:discordSetup.rolesTitle")}</Text>
          <Text muted>{t("dashboard:discordSetup.rolesHint")}</Text>
        </Panel.Header>
        <Panel.Body>
          <div className="discord-setup-editor__list">
            {roles.map((role, index) => {
              const mode = role.mode ?? (role.discordRoleId ? "link" : "create")
              return (
                <div key={role.key} className="discord-setup-editor__row">
                  <HexColorField
                    value={colorToHex(role.color)}
                    disabled={disabled}
                    aria-label={t("dashboard:discordSetup.roleColor", { name: role.name })}
                    onChange={(hex) => updateRole(index, { color: hexToColor(hex) })}
                  />
                  <Input
                    value={role.name}
                    disabled={disabled}
                    aria-label={t("dashboard:discordSetup.channelName", { key: role.key })}
                    onChange={(event) => updateRole(index, { name: event.target.value })}
                  />
                  <EntitySelect
                    className="discord-setup-editor__select"
                    value={mode}
                    disabled={disabled}
                    onValueChange={(next) =>
                      updateRole(index, {
                        mode: (next ?? "create") as "create" | "link",
                        discordRoleId: next === "create" ? undefined : role.discordRoleId,
                      })
                    }
                    options={[
                      { value: "create", label: t("dashboard:discordSetup.modeCreate") },
                      { value: "link", label: t("dashboard:discordSetup.modeLink") },
                    ]}
                  />
                  {mode === "link" ? (
                    <EntitySelect
                      className="discord-setup-editor__select"
                      value={role.discordRoleId ?? null}
                      disabled={disabled}
                      placeholder={t("dashboard:discordSetup.selectRole")}
                      onValueChange={(next) => updateRole(index, { discordRoleId: next ?? undefined })}
                      options={liveRoles.map((live) => ({
                        value: live.id,
                        label: live.name ?? live.id,
                      }))}
                    />
                  ) : (
                    <span className="discord-setup-editor__meta">{role.key}</span>
                  )}
                  <label className="discord-setup-editor__check">
                    <Checkbox
                      checked={Boolean(role.clearAssignedMembers)}
                      disabled={disabled}
                      onCheckedChange={(checked) => {
                        if (checked !== true) {
                          updateRole(index, { clearAssignedMembers: false })
                          return
                        }
                        void feedback
                          .confirm({
                            title: t("dashboard:discordSetup.clearRoleTitle"),
                            description:
                              t("dashboard:discordSetup.clearRoleBody"),
                            confirmLabel: t("dashboard:discordSetup.enableClear"),
                            destructive: true,
                          })
                          .then((ok) => {
                            if (ok) updateRole(index, { clearAssignedMembers: true })
                          })
                      }}
                    />
                    <Text>{t("dashboard:discordSetup.clearMembers")}</Text>
                  </label>
                </div>
              )
            })}
          </div>
        </Panel.Body>
      </Panel>

      <Panel>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:discordSetup.assignedTitle")}</Text>
          <Text muted>{t("dashboard:discordSetup.assignedHint")}</Text>
        </Panel.Header>
        <Panel.Body>
          {groupedMembers.size ? (
            <div className="discord-setup-editor__assignments">
              {[...groupedMembers.entries()].map(([key, members]) => (
                <div key={key} className="discord-setup-editor__assignment">
                  <div className="discord-setup-editor__assignment-head">
                    <span
                      className="discord-setup-editor__dot"
                      style={{
                        background: colorToHex(
                          roles.find((role) => role.key === key)?.color ?? 0x95a5a6,
                        ),
                      }}
                    />
                    <Text style={{ fontWeight: 600 }}>
                      {roles.find((role) => role.key === key)?.name ?? key}
                    </Text>
                  </div>
                  <div className="discord-setup-editor__assignment-users">
                    {members.map((member) => (
                      <span key={member.id} className="discord-setup-editor__user">
                        <EntityThumb kind="avatar" name={member.name ?? member.id} src={member.avatar} />
                        <Text>{member.name ?? member.id}</Text>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Text muted>{t("dashboard:discordSetup.assignedEmpty")}</Text>
          )}
        </Panel.Body>
      </Panel>

      <Dialog open={permissionsFor !== null} onOpenChange={(open) => !open && setPermissionsFor(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {t("dashboard:discordSetup.permissions")} · {permissionChannel ? `#${permissionChannel.name}` : ""}
            </DialogTitle>
          </DialogHeader>
          {permissionChannel ? (
            <Stack spacing="tight">
              <EntitySelect
                value={permissionChannel.permissionPreset}
                onValueChange={(next) =>
                  updateChannel(permissionChannel.key, { permissionPreset: next ?? "public_chat" })
                }
                options={PRESETS.map((preset) => ({ value: preset, label: t(`dashboard:discordSetup.presets.${preset}`) }))}
              />
              <div className="discord-setup-editor__permission-grid">
                {visibleRoles.map((role) => {
                  const flags = channelPermissionFlags(permissionChannel, roles)[role.key] ?? {
                    view: false,
                    send: false,
                  }
                  return (
                    <div key={role.key} className="discord-setup-editor__permission-row">
                      <span
                        className="discord-setup-editor__dot"
                        style={{ background: colorToHex(role.color) }}
                      />
                      <Text>{role.name}</Text>
                      <label className="discord-setup-editor__check">
                        <Checkbox
                          checked={flags.view}
                          aria-label={`${role.name}: ${t("dashboard:discordSetup.view")}`}
                          onCheckedChange={() =>
                            updateChannel(permissionChannel.key, {
                              rolePermissions: toggleChannelPermission(
                                permissionChannel,
                                role.key,
                                "view",
                              ).rolePermissions,
                            })
                          }
                        />
                        <Text>{t("dashboard:discordSetup.view")}</Text>
                      </label>
                      <label className="discord-setup-editor__check">
                        <Checkbox
                          checked={flags.send}
                          aria-label={`${role.name}: ${t("dashboard:discordSetup.send")}`}
                          onCheckedChange={() =>
                            updateChannel(permissionChannel.key, {
                              rolePermissions: toggleChannelPermission(
                                permissionChannel,
                                role.key,
                                "send",
                              ).rolePermissions,
                            })
                          }
                        />
                        <Text>{t("dashboard:discordSetup.send")}</Text>
                      </label>
                    </div>
                  )
                })}
              </div>
              <Text muted>
                {t("dashboard:discordSetup.overridesHint")}
              </Text>
            </Stack>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
