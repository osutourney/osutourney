import type { ComponentType } from "react"
import {
  IconBrandDiscord,
  IconBrandFacebook,
  IconBrandGithub,
  IconBrandInstagram,
  IconBrandTiktok,
  IconBrandTwitch,
  IconBrandX,
  IconBrandYoutube,
  IconExternalLink,
  IconMusic,
} from "@tabler/icons-react"

export type SocialNetwork =
  | "discord"
  | "youtube"
  | "twitch"
  | "twitter"
  | "instagram"
  | "tiktok"
  | "facebook"
  | "osu"
  | "github"
  | "website"

const NETWORK_ICONS: Record<
  SocialNetwork,
  ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  discord: IconBrandDiscord,
  youtube: IconBrandYoutube,
  twitch: IconBrandTwitch,
  twitter: IconBrandX,
  instagram: IconBrandInstagram,
  tiktok: IconBrandTiktok,
  facebook: IconBrandFacebook,
  osu: IconMusic,
  github: IconBrandGithub,
  website: IconExternalLink,
}

export function detectSocialNetwork(url: string): SocialNetwork {
  let host = ""
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "")
  } catch {
    return "website"
  }

  if (host === "discord.gg" || host === "discord.com" || host.endsWith(".discord.com")) {
    return "discord"
  }
  if (host === "youtube.com" || host === "youtu.be" || host === "m.youtube.com") {
    return "youtube"
  }
  if (host === "twitch.tv") return "twitch"
  if (host === "x.com" || host === "twitter.com" || host === "mobile.twitter.com") {
    return "twitter"
  }
  if (host === "instagram.com") return "instagram"
  if (host === "tiktok.com") return "tiktok"
  if (host === "facebook.com" || host === "fb.com" || host === "m.facebook.com") {
    return "facebook"
  }
  if (host === "osu.ppy.sh") return "osu"
  if (host === "github.com") return "github"
  return "website"
}

export function socialNetworkIcon(network: SocialNetwork) {
  return NETWORK_ICONS[network]
}

export function socialLinkAriaLabel(label: string, url: string): string {
  const trimmed = label.trim()
  if (trimmed) return trimmed
  return detectSocialNetwork(url)
}