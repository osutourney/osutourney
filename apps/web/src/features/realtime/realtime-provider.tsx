"use client"

import type { RoomSubscription } from "@osutourney/api-client"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import type { Socket } from "socket.io-client"
import { apiSend, auth } from "@/lib/api"
import { env } from "@/lib/env"

export type RealtimeHandler = (event: string, data: unknown) => void

type RealtimeContextValue = {
  status: "off" | "connecting" | "connected" | "error"
  subscribe: (subscription: RoomSubscription, handler: RealtimeHandler) => () => void
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null)

/** Keep the socket briefly when room refs hit 0 during client navigations. */
const DISCONNECT_DEBOUNCE_MS = 3000

/** At most one session renewal per minute, so a room the user cannot join does not loop. */
const RENEW_EVERY_MS = 60_000

function subscriptionKey(subscription: RoomSubscription) {
  return [
    subscription.edition_id ?? "",
    subscription.lobby_id ?? "",
    subscription.room ?? "",
  ].join("|")
}

/** Signed out this fails, and the socket connects as a visitor. */
const socketTicket = () => apiSend<{ ticket: string }>("/auth/ws-ticket", "POST").then((body) => body.ticket)

type RealtimeModule = typeof import("./realtime-client")

type RoomEntry = {
  subscription: RoomSubscription
  refs: number
  handlers: Set<RealtimeHandler>
}

/**
 * One Socket.IO connection for the app. Pages subscribe/unsubscribe rooms
 * via `useRealtimeRoom`; handlers are fan-out filtered client-side.
 *
 * The session cookie only reaches the API host, so each connection carries a short ticket
 * from `POST /auth/ws-ticket`.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const socketRef = useRef<Socket | null>(null)
  const moduleRef = useRef<RealtimeModule | null>(null)
  const loadingRef = useRef(false)
  const renewedAtRef = useRef(0)
  const roomsRef = useRef(new Map<string, RoomEntry>())
  const disconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [status, setStatus] = useState<RealtimeContextValue["status"]>("off")

  const clearDisconnectTimer = useCallback(() => {
    if (!disconnectTimerRef.current) return
    clearTimeout(disconnectTimerRef.current)
    disconnectTimerRef.current = null
  }, [])

  const tearDownSocket = useCallback(() => {
    clearDisconnectTimer()
    const sock = socketRef.current
    if (!sock) return
    sock.removeAllListeners()
    sock.disconnect()
    socketRef.current = null
    setStatus("off")
  }, [clearDisconnectTimer])

  const scheduleDisconnectIfIdle = useCallback(() => {
    if (roomsRef.current.size > 0) return
    clearDisconnectTimer()
    disconnectTimerRef.current = setTimeout(() => {
      disconnectTimerRef.current = null
      if (roomsRef.current.size > 0) return
      tearDownSocket()
    }, DISCONNECT_DEBOUNCE_MS)
  }, [clearDisconnectTimer, tearDownSocket])

  /** The session cookie is short-lived: a tab that reconnects later has to renew it first. */
  const renewSession = useCallback(async (socket: Socket) => {
    if (Date.now() - renewedAtRef.current < RENEW_EVERY_MS) return
    renewedAtRef.current = Date.now()
    const renewed = await auth.refresh().then(() => true, () => false)
    // Signed out: a live connection keeps its public rooms, a closed one comes back as a visitor.
    if (socketRef.current === socket && (renewed || !socket.connected)) socket.disconnect().connect()
  }, [])

  const joinRoom = useCallback((socket: Socket, subscription: RoomSubscription) => {
    void moduleRef.current?.subscribeRoom(socket, subscription).then((ack) => {
      if (ack.ok) return
      console.warn("realtime subscribe failed", subscriptionKey(subscription), ack.error)
      if (ack.error === "unauthorized") void renewSession(socket)
    })
  }, [renewSession])

  /** Rooms joined before it connects are subscribed on `connect`. */
  const ensureSocket = useCallback(async () => {
    clearDisconnectTimer()
    if (socketRef.current || loadingRef.current) return
    if (!env.NEXT_PUBLIC_WS_URL) {
      console.warn("realtime: NEXT_PUBLIC_WS_URL missing")
      setStatus("error")
      return
    }

    loadingRef.current = true
    try {
      moduleRef.current ??= await import("./realtime-client")
    } catch (error) {
      console.warn("realtime client failed to load", error)
      setStatus("error")
      return
    } finally {
      loadingRef.current = false
    }
    // Everyone may have left while it loaded.
    if (roomsRef.current.size === 0) return

    const socket = moduleRef.current.createRealtimeClient({
      wsUrl: env.NEXT_PUBLIC_WS_URL,
      withCredentials: true,
      token: socketTicket,
    })
    socketRef.current = socket
    setStatus("connecting")

    socket.on("connect", () => {
      setStatus("connected")
      for (const entry of roomsRef.current.values()) joinRoom(socket, entry.subscription)
    })
    socket.on("disconnect", (reason) => {
      setStatus(roomsRef.current.size > 0 ? "connecting" : "off")
      // The server closed it (expired session): socket.io does not come back on its own.
      if (reason === "io server disconnect") void renewSession(socket)
    })
    socket.on("connect_error", () => setStatus("error"))
    socket.onAny((event: string, data: unknown) => {
      for (const entry of roomsRef.current.values()) {
        for (const handler of entry.handlers) handler(event, data)
      }
    })

    socket.connect()
  }, [clearDisconnectTimer, joinRoom, renewSession])

  const subscribe = useCallback(
    (subscription: RoomSubscription, handler: RealtimeHandler) => {
      const key = subscriptionKey(subscription)
      const socket = socketRef.current
      let entry = roomsRef.current.get(key)
      if (!entry) {
        entry = { subscription, refs: 0, handlers: new Set() }
        roomsRef.current.set(key, entry)
        if (socket?.connected) joinRoom(socket, subscription)
      }
      entry.refs += 1
      entry.handlers.add(handler)
      void ensureSocket()

      return () => {
        const current = roomsRef.current.get(key)
        if (!current) return
        current.handlers.delete(handler)
        current.refs -= 1
        if (current.refs > 0) return
        roomsRef.current.delete(key)
        const sock = socketRef.current
        if (sock?.connected) {
          void moduleRef.current?.unsubscribeRoom(sock, current.subscription).catch(() => undefined)
        }
        scheduleDisconnectIfIdle()
      }
    },
    [ensureSocket, joinRoom, scheduleDisconnectIfIdle],
  )

  useEffect(() => {
    const rooms = roomsRef.current
    return () => {
      rooms.clear()
      tearDownSocket()
    }
  }, [tearDownSocket])

  const value = useMemo(() => ({ status, subscribe }), [status, subscribe])

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext)
  if (!ctx) throw new Error("useRealtime must be used within RealtimeProvider")
  return ctx
}
