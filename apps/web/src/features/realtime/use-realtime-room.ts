"use client"

import type { RoomSubscription } from "@osutourney/api-client"
import { useEffect, useRef } from "react"
import { useRealtime, type RealtimeHandler } from "./realtime-provider"

function subscriptionKey(subscription: RoomSubscription | null) {
  if (!subscription) return ""
  return [
    subscription.edition_id ?? "",
    subscription.lobby_id ?? "",
    subscription.room ?? "",
  ].join("|")
}

/**
 * Subscribe to a Nest WS room through the global RealtimeProvider.
 * Pass exactly one of `edition_id` | `lobby_id` | `room` (contracts schema).
 */
export function useRealtimeRoom(
  subscription: RoomSubscription | null,
  onEvent: RealtimeHandler,
) {
  const { subscribe } = useRealtime()
  const handler = useRef(onEvent)
  handler.current = onEvent
  const key = subscriptionKey(subscription)

  useEffect(() => {
    if (!subscription || !key) return
    return subscribe(subscription, (event, data) => handler.current(event, data))
    // subscription identity is captured via key
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [key, subscribe])
}

/**
 * Invalidate React Query keys when any matching realtime event arrives.
 * Debounced so bulk jobs (e.g. auto-screen) do not stampede the API.
 */
export function useRealtimeInvalidate(
  subscription: RoomSubscription | null,
  onEvent: RealtimeHandler,
  eventMatch?: (event: string) => boolean,
  debounceMs = 750,
) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<{ event: string; data: unknown } | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  useRealtimeRoom(subscription, (event, data) => {
    if (eventMatch && !eventMatch(event)) return
    pending.current = { event, data }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const next = pending.current
      pending.current = null
      timer.current = null
      if (next) onEvent(next.event, next.data)
    }, debounceMs)
  })
}

export function matchesAnyPrefix(event: string, prefixes: string[]) {
  const normalized = event.toLowerCase()
  return prefixes.some((p) => normalized.startsWith(p.toLowerCase()) || normalized.includes(p.toLowerCase()))
}
