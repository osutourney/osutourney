"use client"

import { useOpsHomePage } from "@/features/ops/use-ops-home-page"
import { OpsHomeView } from "@/features/ops/ops-home-view"

export default function OpsHomePage() {
  const model = useOpsHomePage()

  return <OpsHomeView model={model} />
}
