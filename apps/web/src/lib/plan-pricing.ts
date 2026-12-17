import { DONATION_MONTHS, DONATION_USD } from "@/lib/guild-plans"

/** $5 USD donation unlocks automation on a guild for 30 days. */
export const DONATION_MONTHLY_USD = DONATION_USD
export const DONATION_DURATION_MONTHS = DONATION_MONTHS

export { DONATION_MONTHS, DONATION_USD }

export function formatUsd(amount: number, locale?: string): string {
  return new Intl.NumberFormat(locale || "en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount)
}
