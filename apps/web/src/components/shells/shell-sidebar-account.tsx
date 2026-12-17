"use client"

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@osutourney/ui"
import { IconBrandDiscord } from "@tabler/icons-react"
import { useParams } from "next/navigation"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { NavUser } from "@/components/shells/nav-user"

/** Sidebar session control — NavUser when signed in, Discord login when not. */
export function ShellSidebarAccount() {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const { user, loading, login } = useAuth()

  if (loading) return null
  if (user) return <NavUser />

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size="lg"
          tooltip={t("auth.login")}
          onClick={() => login()}
        >
          <IconBrandDiscord />
          <span>{t("auth.login")}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
