"use client"

import { Button, EmptyState } from "@osutourney/ui"
import { IconBrandDiscord } from "@tabler/icons-react"
import { useParams } from "next/navigation"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useAuth } from "./auth-provider"

/** Shown where the API answers DISCORD_REQUIRED: joining or organizing needs a linked Discord. */
export function LinkDiscordPrompt({ description }: { description: string }) {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const { linkProvider } = useAuth()

  return (
    <EmptyState title={t("auth.linkDiscordTitle")} description={description}>
      <Button onClick={() => void linkProvider("discord")}>
        <IconBrandDiscord size={16} aria-hidden />
        {t("auth.linkDiscord")}
      </Button>
    </EmptyState>
  )
}
