"use client"

import { usePlayersPage } from "@/features/players/use-players-page"
import { PlayersView } from "@/features/players/players-view"

export default function PlayersPage() {
  const model = usePlayersPage()

  return <PlayersView model={model} />
}
