import type { DiscordGuildOption } from "@/features/tournament-discord/discord-guild-picker"
import '@osutourney/i18n/dashboard';
import {
  IconChristmasTree,
  IconDeviceDesktop,
  IconGhost2,
  IconLeaf,
  IconMoon,
  IconPlant,
  IconSnowflake,
  IconSun,
  IconSunHigh,
  IconCircleOff,
} from '@tabler/icons-react';
import { TIMEZONE_STORAGE_KEY } from '@/lib/user-preferences';
import '../../app/[lng]/settings/settings.css';

export type GuildOption = DiscordGuildOption

export type TournamentOption = { id: number; name: string }

export const TZ_KEY = TIMEZONE_STORAGE_KEY

export const THEME_OPTIONS = [
  { id: "light", icon: <IconSun size={16} /> },
  { id: "dark", icon: <IconMoon size={16} /> },
  { id: "system", icon: <IconDeviceDesktop size={16} /> },
] as const

export const SEASON_OPTIONS = [
  { id: "auto", icon: <IconDeviceDesktop size={16} /> },
  { id: "spring", icon: <IconPlant size={16} /> },
  { id: "summer", icon: <IconSunHigh size={16} /> },
  { id: "autumn", icon: <IconLeaf size={16} /> },
  { id: "winter", icon: <IconSnowflake size={16} /> },
  { id: "halloween", icon: <IconGhost2 size={16} /> },
  { id: "christmas", icon: <IconChristmasTree size={16} /> },
  { id: "off", icon: <IconCircleOff size={16} /> },
] as const
