"use client"

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"
import { cn, ThemedPortal, playSound } from "@osutourney/ui"

type ToastTone = "success" | "error" | "info" | "pending"

type ToastItem = {
  id: string
  message: string
  tone: ToastTone
}

type NotifyApi = {
  success: (message: string) => void
  /** Accepts a message or the caught error itself (its `message` is shown, never `ApiError: …`). */
  error: (message: unknown) => void
  info: (message: string) => void
  /** Sticky until dismissed — use while a mutation is in flight. */
  pending: (message: string) => () => void
}

/** Human text for a toast from a string, an `Error` or whatever was thrown. */
export function toastText(value: unknown): string {
  if (typeof value === "string") return value
  if (value instanceof Error && value.message) return value.message
  return String(value)
}

const NotifyContext = createContext<NotifyApi | null>(null)

export function NotifyProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const push = useCallback(
    (message: string, tone: ToastTone, ttlMs = 4200) => {
      const id = crypto.randomUUID()
      if (tone !== "pending") playSound(tone === "info" ? "notify" : tone)
      setItems((prev) => [...prev, { id, message, tone }])
      if (ttlMs > 0) {
        window.setTimeout(() => dismiss(id), ttlMs)
      }
      return id
    },
    [dismiss],
  )

  const api = useMemo<NotifyApi>(
    () => ({
      success: (message) => {
        push(message, "success")
      },
      error: (message) => {
        push(toastText(message), "error")
      },
      info: (message) => {
        push(message, "info")
      },
      pending: (message) => {
        const id = push(message, "pending", 0)
        return () => dismiss(id)
      },
    }),
    [dismiss, push],
  )

  return (
    <NotifyContext.Provider value={api}>
      {children}
      <ThemedPortal>
        <div className="toast-stack" aria-live="polite">
          {items.map((item) => (
            <div key={item.id} className={cn("toast", `toast--${item.tone}`)}>
              {item.tone === "pending" ? <span className="toast__spinner" aria-hidden /> : null}
              {item.message}
            </div>
          ))}
        </div>
      </ThemedPortal>
    </NotifyContext.Provider>
  )
}

export function useNotify(): NotifyApi {
  const ctx = useContext(NotifyContext)
  if (!ctx) throw new Error("useNotify must be used within NotifyProvider")
  return ctx
}
