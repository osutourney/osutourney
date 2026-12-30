"use client"

import { useDiscordSetupPage } from "@/features/discord/use-discord-setup-page"
import { DiscordSetupView } from "@/features/discord/discord-setup-view"

export default function DiscordSetupPage() {
  const model = useDiscordSetupPage()

  return <DiscordSetupView model={model} />
}
