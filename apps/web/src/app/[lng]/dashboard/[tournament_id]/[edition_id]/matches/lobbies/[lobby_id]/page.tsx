"use client"

import { useLobbyDetailPage } from "@/features/matches/use-lobby-detail-page"
import { LobbyDetailView } from "@/features/matches/lobby-detail-view"

export default function LobbyDetailPage() {
  const model = useLobbyDetailPage()

  return <LobbyDetailView model={model} />
}
