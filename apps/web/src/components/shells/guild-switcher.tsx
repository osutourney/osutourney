"use client"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  Text,
} from "@osutourney/ui"
import { IconLayoutGrid, IconSelector, IconServer } from "@tabler/icons-react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { searchDiscordGuilds } from "@/features/discord/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type GuildRow = {
  id?: string
  name?: string
  icon?: string | null
  icon_url?: string | null
  bot_in_guild?: boolean
  botInGuild?: boolean
}

function guildIcon(g: GuildRow) {
  return g.icon_url ?? g.icon ?? null
}

function guildReady(g: GuildRow) {
  return Boolean(g.bot_in_guild ?? g.botInGuild)
}

export function GuildSwitcher() {
  const { lng, guild_id } = useParams<{ lng: string; guild_id?: string }>()
  const { t } = useSiteI18n(lng)
  const router = useRouter()
  const guildsQuery = useQuery({
    queryKey: ["discord-guilds-switcher"],
    queryFn: async () => {
      const res = await searchDiscordGuilds({})
      const items = Array.isArray(res)
        ? res
        : ((res as { items?: unknown[] }).items ?? [])
      return items as GuildRow[]
    },
    staleTime: 60_000,
  })

  const guilds = guildsQuery.data ?? []
  const ready = guilds.filter(guildReady)
  const active =
    ready.find((g) => String(g.id) === String(guild_id)) ??
    ready[0] ??
    null

  if (guildsQuery.isLoading && !active) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" disabled>
            <span className="guild-switcher__tile">
              <IconServer className="icon" />
            </span>
            <span className="guild-switcher__text">
              <span className="guild-switcher__name">{t("dashboard:guild.loading")}</span>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  if (!ready.length || !active) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            size="lg"
            tooltip={t("dashboard:index.title")}
            render={<Link href={`/${lng}/dashboard`} />}
          >
            <span className="guild-switcher__tile">
              <IconLayoutGrid className="icon" />
            </span>
            <span className="guild-switcher__text">
              <span className="guild-switcher__name">{t("dashboard:index.title")}</span>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  const activeName = String(active.name ?? active.id ?? "Guild")
  const activeIcon = guildIcon(active)

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton size="lg" className="guild-switcher__trigger" />
            }
          >
            <span className="guild-switcher__tile">
              {activeIcon ? (
                <img src={activeIcon} alt="" className="guild-switcher__icon" />
              ) : (
                <IconServer className="icon" />
              )}
            </span>
            <span className="guild-switcher__text">
              <span className="guild-switcher__name">{activeName}</span>
              <Text as="span" muted className="guild-switcher__sub">
                {t("dashboard:guild.active")}
              </Text>
            </span>
            <IconSelector className="guild-switcher__chevron" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="guild-switcher__menu"
            align="start"
            side="right"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="guild-switcher__menu-label">
                {t("dashboard:guild.switch")}
              </DropdownMenuLabel>
              {ready.map((guild) => {
                const id = String(guild.id ?? "")
                const name = String(guild.name ?? id)
                const icon = guildIcon(guild)
                return (
                  <DropdownMenuItem
                    key={id}
                    className="guild-switcher__item"
                    onClick={() => router.push(`/${lng}/dashboard/${id}`)}
                  >
                    <span className="guild-switcher__tile guild-switcher__tile--sm">
                      {icon ? (
                        <img src={icon} alt="" className="guild-switcher__icon" />
                      ) : (
                        <IconServer className="icon" />
                      )}
                    </span>
                    <span className="guild-switcher__item-name">{name}</span>
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                onClick={() => router.push(`/${lng}/dashboard`)}
                className="guild-switcher__item"
              >
                <span className="guild-switcher__tile guild-switcher__tile--sm">
                  <IconLayoutGrid className="icon" />
                </span>
                <span className="guild-switcher__item-name">
                  {t("dashboard:guild.allServers")}
                </span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
