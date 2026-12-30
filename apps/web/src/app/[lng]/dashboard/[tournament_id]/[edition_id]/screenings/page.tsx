"use client"

import { useScreeningsPage } from "@/features/screening/use-screenings-page"
import { ScreeningsView } from "@/features/screening/screenings-view"

export default function ScreeningsPage() {
  const model = useScreeningsPage()

  return <ScreeningsView model={model} />
}
