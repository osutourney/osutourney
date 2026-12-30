import {
  IconCalendarEvent,
  IconChartBar,
  IconClipboardCheck,
  IconLayoutDashboard,
  IconListDetails,
  IconMap2,
  IconShieldCheck,
  IconTrophy,
  IconUsers,
  IconUsersGroup,
} from "@tabler/icons-react"
import { DONATION_MONTHLY_USD } from "@/lib/plan-pricing"

export const CYCLE_STEPS = [
  "setup",
  "signups",
  "screening",
  "divisions",
  "bracket",
  "stats",
] as const

export const TOURNAMENTS_HREF = "/tournaments"

export const AUDIENCES = [
  { key: "hosts", Icon: IconLayoutDashboard, href: "/dashboard" },
  { key: "referees", Icon: IconClipboardCheck, href: "/referee" },
  { key: "players", Icon: IconUsersGroup, href: TOURNAMENTS_HREF },
] as const

export const MATCHDAY = [
  { key: "brackets", image: "/marketing/brackets.png", Icon: IconTrophy },
  { key: "mappool", image: "/marketing/mappool.png", Icon: IconMap2 },
  { key: "draft", image: "/marketing/draft.png", Icon: IconListDetails },
  { key: "lobbies", image: "/marketing/lobbies.png", Icon: IconCalendarEvent },
  { key: "autoreferee", image: "/marketing/referee-hero.png", Icon: IconClipboardCheck },
] as const

export const COMMUNITY = [
  { key: "staff", image: "/marketing/staff.png", Icon: IconUsers },
  { key: "sheets", image: "/marketing/team-sheet.png", Icon: IconUsersGroup },
  { key: "screening", image: "/marketing/screening.png", Icon: IconShieldCheck },
  { key: "stats", image: "/marketing/stats.png", Icon: IconChartBar },
] as const

export const SUPPORT_TEASERS = [
  { key: "free", price: 0, href: "/dashboard", featured: false },
  {
    key: "donation",
    price: DONATION_MONTHLY_USD,
    href: "/pricing",
    featured: true,
  },
] as const

export function localeHref(lng: string, path: string) {
  const normalized = path.startsWith("/") ? path : `/${path}`
  return `/${lng}${normalized}`
}
