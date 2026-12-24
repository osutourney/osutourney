"use client"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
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
  useIsMobile,
} from "@osutourney/ui"
import { IconLogout, IconSelector, IconSettings } from "@tabler/icons-react"
import { PrefetchLink } from "@/components/prefetch-link"
import { useParams } from "next/navigation"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** `side`: where the menu opens. By default beside the sidebar, or above it when it covers the screen. */
export function NavUser({ side }: { side?: "top" | "right" | "bottom" }) {
  const isMobile = useIsMobile()
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const { user, logout } = useAuth()

  if (!user) return null

  const name = user.username || "User"
  const initials = name.slice(0, 2).toUpperCase()
  const settingsHref = `/${lng}/settings`
  const avatarSrc = user.avatarUrl
    ? `${user.avatarUrl}${user.avatarUrl.includes("?") ? "&" : "?"}size=64`
    : undefined

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="nav-user__sidebar-menu-button"
              />
            }
          >
            <Avatar>
              <AvatarImage src={avatarSrc} alt={name} />
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <span className="nav-user__box">
              <span className="nav-user__name">{name}</span>
              <span className="nav-user__handle">@{name}</span>
            </span>
            <IconSelector className="nav-user__icon" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="nav-user__dropdown"
            side={side ?? (isMobile ? "top" : "right")}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="nav-user__dropdown-label">
                <span className="nav-user__dropdown-head">
                  <Avatar>
                    <AvatarImage src={avatarSrc} alt={name} />
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                  <span className="nav-user__box">
                    <span className="nav-user__name">{name}</span>
                    <span className="nav-user__handle">@{name}</span>
                  </span>
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              render={<PrefetchLink href={settingsHref} />}
              closeOnClick
            >
              <IconSettings />
              {t("nav.settings")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => void logout()}
            >
              <IconLogout />
              {t("auth.logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
