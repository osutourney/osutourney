"use client"

import { useRoundDetailPage } from "@/features/rounds/use-round-detail-page"
import { RoundDetailView } from "@/features/rounds/round-detail-view"

export default function RoundDetailPage() {
  const model = useRoundDetailPage()

  return <RoundDetailView model={model} />
}
