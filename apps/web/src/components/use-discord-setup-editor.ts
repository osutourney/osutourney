"use client"

import { useMemo, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { newDiscordCategoryId, type DiscordSetupChannel, type EditionDiscordSetup } from "@/lib/discord-setup"
import { type DiscordAssignedMember } from "./discord-setup-editor-helpers"

export function useDiscordSetupEditor({
  value,
  onChange,
  assignedMembers = [],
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

  return {
    t,
    feedback,
    permissionsFor,
    setPermissionsFor,
    categories,
    roles,
    updateRole,
    updateChannel,
    updateCategory,
    addCategory,
    removeCategory,
    moveCategory,
    channelsInCategory,
    enableChannel,
    disableChannel,
    moveChannel,
    availableChannels,
    permissionChannel,
    visibleRoles,
    groupedMembers,
  }
}
