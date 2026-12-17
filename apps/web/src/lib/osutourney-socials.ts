import type { SocialNetwork } from "@/lib/social-link-meta"
import {
  OSUTOURNEY_DISCORD_INVITE,
  OSUTOURNEY_GITHUB_ORG,
} from "@/lib/osutourney-links"

/**
 * Official OsuTourney social presence for the marketing footer.
 * Update hrefs when accounts change; omit entries to hide an icon.
 */
export const OSUTOURNEY_SOCIALS: ReadonlyArray<{
  network: SocialNetwork
  href: string
  label: string
}> = [
  {
    network: "discord",
    href: OSUTOURNEY_DISCORD_INVITE,
    label: "Discord",
  },
  {
    network: "github",
    href: OSUTOURNEY_GITHUB_ORG,
    label: "GitHub",
  },
]