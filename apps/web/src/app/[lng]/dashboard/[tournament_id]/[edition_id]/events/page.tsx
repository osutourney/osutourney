"use client"

import { useParams } from "next/navigation"
import { EventsView } from "@/features/events/events-view"
import { useEditionCan } from "@/hooks/use-edition-access"

export default function EventsPage() {
  const { edition_id } = useParams<{ edition_id: string }>()
  const canModify = useEditionCan(edition_id, ["modifyLobbies"])

  return <EventsView editionId={edition_id} canModify={canModify} />
}
