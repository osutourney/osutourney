export type BotHelpRole = "anyone" | "staff" | "admin"

export type BotHelpCommand = {
  name: string
  description: string
  min_role: BotHelpRole
  requires_active_edition?: boolean
  example?: string
  success?: string
  error?: string
}

export type BotHelpGroup = {
  name: string
  description: string
  commands: BotHelpCommand[]
}

export type BotCommandsCatalog = {
  groups: BotHelpGroup[]
  notes?: string[]
  lang?: string
}