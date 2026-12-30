import { io, type Socket } from "socket.io-client"
import { z } from "zod"

/** Local mirror of contracts `wsRoomSubscriptionSchema` (avoids hard dep at install). */
const idSchema = z.coerce.number().int().positive()

const presenceAvatarInputSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  avatarUrl: z.string().max(512).nullable().optional(),
})

const wsRoomSubscriptionSchema = z
  .object({
    edition_id: idSchema.optional(),
    lobby_id: idSchema.optional(),
    room: z
      .string()
      .regex(
        /^(edition|lobby|bracket-node|match|team-workspace|team-sheet|team|user|round|mappool):\d+$/i,
      )
      .optional(),
    presence: presenceAvatarInputSchema.optional(),
  })
  .refine(
    (value) => [value.edition_id, value.lobby_id, value.room].filter(Boolean).length === 1,
    { message: "exactly one room id is required" },
  )

export type RoomSubscription = z.infer<typeof wsRoomSubscriptionSchema>

export type RealtimeClientOptions = {
  wsUrl: string
  /**
   * Access JWT or socket ticket, when cookies are not sent cross-origin to the WS host. A function
   * is asked on every connection attempt; `null` connects as a visitor.
   */
  token?: string | (() => Promise<string | null>)
  withCredentials?: boolean
}

function socketAuth(token: RealtimeClientOptions["token"]) {
  if (typeof token !== "function") return token ? { token } : undefined
  return (send: (auth: object) => void) => {
    void token().then(
      (value) => send(value ? { token: value } : {}),
      () => send({}),
    )
  }
}

export function createRealtimeClient(options: RealtimeClientOptions): Socket {
  return io(options.wsUrl, {
    autoConnect: false,
    // Straight to WebSocket (one request, not seven); long polling only where it is blocked.
    transports: ["websocket", "polling"],
    tryAllTransports: true,
    withCredentials: options.withCredentials ?? true,
    auth: socketAuth(options.token),
  })
}

function emitAck<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise<T>((resolve) => {
    socket.emit(event, payload, (ack: T) => {
      resolve(ack)
    })
  })
}

export function subscribeRoom(socket: Socket, subscription: RoomSubscription) {
  const parsed = wsRoomSubscriptionSchema.parse(subscription)
  return emitAck<{ ok: boolean; room?: string; error?: string }>(socket, "room.subscribe", parsed)
}

export function unsubscribeRoom(socket: Socket, subscription: RoomSubscription) {
  const parsed = wsRoomSubscriptionSchema.parse(subscription)
  return emitAck<{ ok: boolean }>(socket, "room.unsubscribe", parsed)
}
