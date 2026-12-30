import type { BotHelpCommand, BotHelpGroup, BotHelpRole } from "@/features/site/bot-commands-types"

export const FILTER_KEYS = ["q", "role", "category"] as const

export const ROLE_ORDER: BotHelpRole[] = ["anyone", "staff", "admin"]

export type CommandRow = { group: BotHelpGroup; command: BotHelpCommand; usage: string }

export function roleBadgeVariant(
  role: BotHelpRole,
): "default" | "secondary" | "outline" | "destructive" {
  switch (role) {
    case "admin":
      return "destructive"
    case "staff":
      return "default"
    default:
      return "outline"
  }
}

export function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function commandUsage(groupName: string, commandName: string) {
  if (groupName === commandName) return `/${commandName}`
  return `/${groupName} ${commandName}`
}

export function writeClipboard(text: string) {
  if (typeof navigator === "undefined" || !navigator.clipboard) return
  void navigator.clipboard.writeText(text)
}

export type CommandPageItem = {
  group: string
  groupDescription?: string
  name: string
  description: string
  min_role: BotHelpRole
}
