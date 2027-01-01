import type { EventIcon } from "@osutourney/contracts/events"
import {
  IconBrandDiscord, IconBrandTwitch, IconBrandYoutube, IconBroadcast, IconCalendar, IconDownload,
  IconExternalLink, IconFileText, IconGift, IconInfoCircle, IconLink, IconListNumbers, IconMusic,
  IconPlayerPlay, IconTable, IconTrophy, IconUsers, IconVideo,
} from "@tabler/icons-react"
import type { ComponentType } from "react"

export const EVENT_ICONS: Record<EventIcon, ComponentType<{ size?: number }>> = {
  link: IconLink,
  youtube: IconBrandYoutube,
  twitch: IconBrandTwitch,
  discord: IconBrandDiscord,
  live: IconBroadcast,
  video: IconVideo,
  music: IconMusic,
  table: IconTable,
  "file-text": IconFileText,
  "list-numbers": IconListNumbers,
  calendar: IconCalendar,
  users: IconUsers,
  trophy: IconTrophy,
  gift: IconGift,
  download: IconDownload,
  play: IconPlayerPlay,
  info: IconInfoCircle,
  "external-link": IconExternalLink,
}
