"use client"

import { useOpsMembersPage } from "@/features/ops/use-ops-members-page"
import { OpsMembersView } from "@/features/ops/ops-members-view"

export default function OpsMembersPage() {
  const model = useOpsMembersPage()

  return <OpsMembersView model={model} />
}
