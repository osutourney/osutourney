import { apiGet, apiSend } from "@/lib/api"
import { formatDate } from "@/lib/format-date"

export type BillingSnapshot = Record<string, unknown>

/** Aligns with Nest `billingSubscribeSchema` (guild_id or guild_ids required). */
export type SubscribeBillingBody = {
  guild_id?: string
  guild_ids?: string[]
  months?: number
  planCode?: "free" | "pro" | "donor"
  billingInterval?: "month" | "year"
  successPath?: string
  cancelPath?: string
  clientActionKey?: string
}

export type CancelBillingBody = {
  guild_id: string
}

/** Legacy prepaid checkout helper kept for API compatibility; not used by web UI. */
export async function subscribeBilling(body: SubscribeBillingBody) {
  return apiSend<{ url?: string; checkoutUrl?: string }>("/user/billing/subscribe", "POST", body)
}

export async function getGuildBilling(guild_id: string) {
  return apiGet<BillingSnapshot>(`/dashboard/billing/guilds/${guild_id}`)
}

export type DonationHistoryRow = {
  id: number | string
  type: string
  status: string
  amountCents: number | null
  currency: string | null
  months: number | null
  provider: string
  createdAt: string | null
  processedAt: string | null
}

export async function getGuildDonationHistory(guild_id: string) {
  return apiGet<DonationHistoryRow[]>(`/dashboard/billing/guilds/${guild_id}/history`)
}

export function billingField(
  billing: BillingSnapshot | null | undefined,
  keys: string[],
): string {
  if (!billing) return "—"
  for (const key of keys) {
    const value = billing[key]
    if (value != null && value !== "") return String(value)
  }
  return "—"
}

/** Like `billingField` but renders the value as a formatted date. */
export function billingDateField(
  billing: BillingSnapshot | null | undefined,
  keys: string[],
  locale: string,
): string {
  const raw = billingField(billing, keys)
  return raw === "—" ? raw : formatDate(raw, { locale, style: "long" })
}

export function checkoutUrlFrom(res: { url?: string; checkoutUrl?: string } | null | undefined) {
  if (!res) return null
  return res.url || res.checkoutUrl || null
}
