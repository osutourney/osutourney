"use client"

import { useRoundsPage } from "@/features/rounds/use-rounds-page"
import { RoundsView } from "@/features/rounds/rounds-view"

export default function RoundsPage() {
  const model = useRoundsPage()

  return <RoundsView model={model} />
}
