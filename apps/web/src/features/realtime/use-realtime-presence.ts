"use client"

import type { RoomSubscription } from "@osutourney/api-client"
import { presenceSnapshotSchema } from '@osutourney/contracts';
import { useEffect, useMemo, useState } from "react"
import { useRealtimeRoom } from "./use-realtime-room"

export type PresenceViewer = {
  userId: string
  name: string
  avatarUrl: string | null
}

function roomKey(subscription: RoomSubscription | null) {
  if (!subscription) return ""
  if (subscription.room != null) return subscription.room
  if (subscription.edition_id) return `edition:${subscription.edition_id}`
  return subscription.lobby_id ? `lobby:${subscription.lobby_id}` : ""
}

/** Consumes `presence:snapshot` emitted by the WS gateway on room changes. */
export function useRealtimePresence(
  subscription: RoomSubscription | null,
  excludeUserId?: string,
): PresenceViewer[] {
  const [viewers, setViewers] = useState<PresenceViewer[]>([])
  const room = roomKey(subscription)

  useRealtimeRoom(subscription, (event, data) => {
    if (event !== "presence:snapshot") return
    const parsed = presenceSnapshotSchema.safeParse(data)
    if (!parsed.success || parsed.data.room !== room) return
    const next = parsed.data.users
      .map((user) => ({
        userId: String(user.userId),
        name: String(user.name),
        avatarUrl: typeof user.avatarUrl === "string" ? user.avatarUrl : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
    setViewers((current) => (
      JSON.stringify(current) === JSON.stringify(next) ? current : next
    ))
  })

  useEffect(() => setViewers([]), [room])

  return useMemo(
    () => viewers.filter((viewer) => viewer.userId !== String(excludeUserId ?? "")),
    [viewers, excludeUserId],
  )
}
