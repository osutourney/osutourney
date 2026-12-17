import type { MetadataRoute } from "next"
import { env } from "@/lib/env"

export default function robots(): MetadataRoute.Robots {
  const base = env.NEXT_PUBLIC_APP_URL
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/ops/",
        "/dashboard/",
        "/billing/",
        "/settings/",
        "/my-tourneys/",
        "/my-teams/",
        "/checkout/",
        "/sheets/",
        "/staging-gate/",
        "/staging-blocked/",
        "/*/ops/",
        "/*/dashboard/",
        "/*/billing/",
        "/*/settings/",
        "/*/my-tourneys/",
        "/*/my-teams/",
        "/*/checkout/",
        "/*/sheets/",
        "/*/staging-gate/",
        "/*/staging-blocked/",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
  }
}
