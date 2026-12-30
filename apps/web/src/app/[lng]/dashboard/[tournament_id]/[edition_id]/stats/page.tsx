"use client"

import { useStatisticsPage } from "@/features/stats/use-statistics-page"
import { StatisticsView } from "@/features/stats/statistics-view"

export default function StatisticsPage() {
  const model = useStatisticsPage()

  return <StatisticsView model={model} />
}
