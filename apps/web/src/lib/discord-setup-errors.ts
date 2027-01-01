import type { EditionDiscordSetup } from "@/lib/discord-setup"

type Translate = (key: string, vars?: Record<string, string | number>) => string

const PLAIN = new Set([
  "discord_bot_token_missing",
  "edition_guild_missing",
  "discord_unreachable",
  "discord_setup_apply_running",
])
const OF_ENTRY = new Set([
  "not_in_server",
  "forbidden_role",
  "above_bot",
  "missing_link_id",
  "wrong_kind",
  "missing_category",
])
const INVALID = "discord_setup_invalid:"

/** One code of the setup API, such as `roles:host:above_bot`, as a sentence. */
export function describeDiscordError(code: string, setup: EditionDiscordSetup | null, t: Translate): string {
  if (PLAIN.has(code)) return t(`dashboard:discordSetup.errors.${code}`)
  const match = /^(categories|roles|channels):([^:]+):(.+)$/s.exec(code)
  if (!match) return code
  const [, group, key, reason] = match as unknown as [string, "categories" | "roles" | "channels", string, string]
  const rows: Array<{ id?: string; key?: string; name: string }> = setup?.[group] ?? []
  const name = rows.find((row) => (row.key ?? row.id) === key)?.name ?? key
  if (OF_ENTRY.has(reason)) return t(`dashboard:discordSetup.errors.${reason}`, { name })
  const status = /^(\d{3})\b/.exec(reason)?.[1]
  if (status === "403") return t("dashboard:discordSetup.errors.refused", { name })
  if (status === "429") return t("dashboard:discordSetup.errors.rate_limited", { name })
  return t("dashboard:discordSetup.errors.failed", { name, reason: status ?? reason })
}

/** The codes inside a failed save or apply, or inside the stored `lastError`. */
export function discordErrorCodes(error: unknown): string[] {
  if (typeof error === "string") return error.split("; ").filter(Boolean)
  if (!error || typeof error !== "object") return []
  const { body, message } = error as { body?: { errors?: unknown; message?: unknown }; message?: unknown }
  if (Array.isArray(body?.errors)) return body.errors.map(String)
  const text = String(body?.message ?? message ?? "")
  if (text.startsWith(INVALID)) return text.slice(INVALID.length).split(",")
  return PLAIN.has(text) ? [text] : []
}
