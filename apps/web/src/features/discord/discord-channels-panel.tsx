"use client"

import { useState } from "react"
import { Badge, Button, IconButton, Input, Panel, Text } from "@osutourney/ui"
import { IconArrowDown, IconArrowUp, IconLock, IconTrash } from "@tabler/icons-react"
import { EntitySelect } from "@/components/entity-select"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { DiscordPermissionsDialog } from "@/features/discord/discord-permissions-dialog"
import {
  isCustomDiscordKey,
  isRequiredDiscordChannel,
  newDiscordKey,
  type DiscordSetupCategory,
  type DiscordSetupChannel,
  type EditionDiscordSetup,
} from "@/lib/discord-setup"

const NEW = "new"

export function DiscordChannelsPanel({
  value,
  onChange,
  liveChannels,
  liveCategories,
}: {
  value: EditionDiscordSetup
  onChange: (next: EditionDiscordSetup) => void
  liveChannels: Array<{ id: string; name: string; forum: boolean }>
  liveCategories: Array<{ id: string; name: string }>
}) {
  const { t } = useSiteI18n()
  const [permissionsFor, setPermissionsFor] = useState<string | null>(null)
  const categories = value.categories ?? []
  const channels = value.channels ?? []

  const inCategory = (id: string) =>
    channels.filter((row) => row.enabled && row.categoryId === id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  const update = (key: string, patch: Partial<DiscordSetupChannel>) =>
    onChange({ ...value, channels: channels.map((row) => (row.key === key ? { ...row, ...patch } : row)) })
  const updateCategory = (id: string, patch: Partial<DiscordSetupCategory>) =>
    onChange({ ...value, categories: categories.map((row) => (row.id === id ? { ...row, ...patch } : row)) })

  function move(channel: DiscordSetupChannel, step: -1 | 1) {
    const siblings = inCategory(channel.categoryId ?? "")
    const from = siblings.findIndex((row) => row.key === channel.key)
    const to = from + step
    if (to < 0 || to >= siblings.length) return
    siblings.splice(to, 0, ...siblings.splice(from, 1))
    const order = new Map(siblings.map((row, index) => [row.key, index]))
    onChange({ ...value, channels: channels.map((row) => (order.has(row.key) ? { ...row, order: order.get(row.key) } : row)) })
  }

  const addChannel = (categoryId: string) =>
    onChange({
      ...value,
      channels: [
        ...channels,
        {
          key: newDiscordKey(),
          name: t("dashboard:discordSetup.newChannelName"),
          enabled: true,
          permissionPreset: "public_chat",
          channelKind: "text",
          categoryId,
          order: inCategory(categoryId).length,
          syncPermissions: true,
          rolePermissions: {},
        },
      ],
    })

  const addCategory = () =>
    onChange({
      ...value,
      categories: [
        ...categories,
        { id: newDiscordKey(), name: t("dashboard:discordSetup.newCategoryName", { n: categories.length + 1 }), order: categories.length },
      ],
    })

  /** Its channels move to the first category left. */
  function removeCategory(id: string) {
    const remaining = categories.filter((row) => row.id !== id)
    const target = remaining[0]?.id
    if (!target) return
    onChange({
      ...value,
      categories: remaining,
      channels: channels.map((row) => (row.categoryId === id ? { ...row, categoryId: target } : row)),
    })
  }

  const available = channels.filter((row) => !row.enabled)

  return (
    <Panel>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:discordSetup.categoriesTitle")}</Text>
        <Text muted>{t("dashboard:discordSetup.categoriesHint")}</Text>
      </Panel.Header>
      <Panel.Body>
        <div className="discord-setup">
          {categories.map((category) => (
            <div key={category.id} className="discord-setup__group">
              <div className="discord-setup__group-head">
                <Input
                  className="discord-setup__name"
                  value={category.name}
                  maxLength={100}
                  aria-label={t("dashboard:discordSetup.categoryName")}
                  onChange={(event) => updateCategory(category.id, { name: event.target.value })}
                />
                <EntitySelect
                  className="discord-setup__select"
                  value={category.discordCategoryId ?? NEW}
                  aria-label={t("dashboard:discordSetup.discordCategory", { name: category.name })}
                  onValueChange={(next) =>
                    updateCategory(category.id, next && next !== NEW
                      ? { discordCategoryId: next, mode: "link" }
                      : { discordCategoryId: undefined, mode: "create" })
                  }
                  options={[
                    { value: NEW, label: t("dashboard:discordSetup.createCategory") },
                    ...liveCategories.map((live) => ({ value: live.id, label: live.name })),
                  ]}
                />
                {categories.length > 1 ? (
                  <IconButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("dashboard:discordSetup.removeNamed", { name: category.name })}
                    onClick={() => removeCategory(category.id)}
                  >
                    <IconTrash aria-hidden />
                  </IconButton>
                ) : null}
              </div>
              {inCategory(category.id).map((channel) => {
                const required = isRequiredDiscordChannel(channel.key)
                return (
                  <div key={channel.key} className="discord-setup__row">
                    <span className="discord-setup__mark" aria-hidden>
                      {channel.channelKind === "forum" ? "▤" : "#"}
                    </span>
                    <Input
                      className="discord-setup__name"
                      value={channel.name}
                      maxLength={100}
                      aria-label={t("dashboard:discordSetup.channelName")}
                      onChange={(event) => update(channel.key, { name: event.target.value })}
                    />
                    {required ? <Badge variant="secondary">{t("dashboard:discordSetup.required")}</Badge> : null}
                    <EntitySelect
                      className="discord-setup__select"
                      value={channel.discordChannelId ?? NEW}
                      aria-label={t("dashboard:discordSetup.discordChannel", { name: channel.name })}
                      onValueChange={(next) =>
                        update(channel.key, next && next !== NEW
                          ? { discordChannelId: next, syncPermissions: false, mode: "link" }
                          : { discordChannelId: undefined, syncPermissions: true, mode: "create" })
                      }
                      options={[
                        { value: NEW, label: t("dashboard:discordSetup.createChannel") },
                        ...liveChannels
                          .filter((live) => live.forum === (channel.channelKind === "forum"))
                          .map((live) => ({ value: live.id, label: live.name })),
                      ]}
                    />
                    <IconButton
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("dashboard:discordSetup.moveUp", { name: channel.name })}
                      onClick={() => move(channel, -1)}
                    >
                      <IconArrowUp aria-hidden />
                    </IconButton>
                    <IconButton
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("dashboard:discordSetup.moveDown", { name: channel.name })}
                      onClick={() => move(channel, 1)}
                    >
                      <IconArrowDown aria-hidden />
                    </IconButton>
                    <IconButton
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("dashboard:discordSetup.permissionsOf", { name: channel.name })}
                      onClick={() => setPermissionsFor(channel.key)}
                    >
                      <IconLock aria-hidden />
                    </IconButton>
                    {required ? null : (
                      <IconButton
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t("dashboard:discordSetup.removeNamed", { name: channel.name })}
                        onClick={() =>
                          isCustomDiscordKey(channel.key)
                            ? onChange({ ...value, channels: channels.filter((row) => row.key !== channel.key) })
                            : update(channel.key, { enabled: false, categoryId: undefined })
                        }
                      >
                        <IconTrash aria-hidden />
                      </IconButton>
                    )}
                  </div>
                )
              })}
              <div>
                <Button size="sm" variant="ghost" onClick={() => addChannel(category.id)}>
                  {t("dashboard:discordSetup.addChannel")}
                </Button>
              </div>
            </div>
          ))}
          <div>
            <Button size="sm" variant="outline" onClick={addCategory}>
              {t("dashboard:discordSetup.addCategory")}
            </Button>
          </div>
          {available.length ? (
            <div className="discord-setup__group">
              <Text muted>{t("dashboard:discordSetup.availableChannels")}</Text>
              <div className="discord-setup__tray">
                {available.map((channel) => (
                  <Button
                    key={channel.key}
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const categoryId = categories[0]?.id
                      update(channel.key, { enabled: true, categoryId, order: inCategory(categoryId ?? "").length })
                    }}
                  >
                    + {channel.name}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </Panel.Body>
      <DiscordPermissionsDialog
        channel={channels.find((row) => row.key === permissionsFor) ?? null}
        roles={value.roles ?? []}
        onChange={(next) => update(next.key, next)}
        onClose={() => setPermissionsFor(null)}
      />
    </Panel>
  )
}
