"use client"

import "@/components/shells/site-bot-commands-commands.css"
import { useCommandsPage } from "@/features/site/use-commands-page"
import { CommandsView } from "@/features/site/commands-view"

export function CommandsClient({
  categories,
  notes,
  error,
}: {
  categories: string[]
  notes?: string[]
  error?: string | null
}) {
  const model = useCommandsPage({ categories, notes, error })

  return <CommandsView model={model} />
}
