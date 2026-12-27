import type { BotHelpCommand, BotHelpGroup, BotHelpRole } from "./bot-commands-types"

type CatalogGroup = {
  name: string
  description: string
  commands: Array<{
    name: string
    description: string
    permission?: string
  }>
}

function permissionToRole(permission?: string): BotHelpRole {
  if (!permission) return "anyone"
  if (permission.startsWith("platform") || permission.includes("admin")) return "admin"
  return "staff"
}

function commandUsage(groupName: string, commandName: string) {
  if (groupName === commandName) return `/${commandName}`
  return `/${groupName} ${commandName}`
}

export function catalogToBotHelp(groups: CatalogGroup[]): BotHelpGroup[] {
  return groups.map((group) => ({
    name: group.name,
    description: group.description,
    commands: group.commands.map(
      (cmd): BotHelpCommand => ({
        name: cmd.name,
        description: cmd.description,
        min_role: permissionToRole(cmd.permission),
        example: commandUsage(group.name, cmd.name),
      }),
    ),
  }))
}