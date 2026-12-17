/** Matches Nest `GET /site/pricing` / `pricingCatalogSchema` in `@osutourney/contracts`. */
export type SitePricingCatalog = {
  currency: "USD"
  monthlyUsd: number
  plans: {
    months: number
    usd: number
    label: string
  }[]
  multiGuild: {
    fullPriceServers: number
    extraServerFactor: number
  }
}