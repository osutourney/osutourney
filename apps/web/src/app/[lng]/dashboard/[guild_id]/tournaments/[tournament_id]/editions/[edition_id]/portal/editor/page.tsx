"use client"

import { useParams } from "next/navigation"
import { PortalEditor } from "@/features/portal-editor/portal-editor"

export default function PortalEditorPage() {
  const { edition_id } = useParams<{ edition_id: string }>()
  return <PortalEditor edition_id={edition_id} />
}
