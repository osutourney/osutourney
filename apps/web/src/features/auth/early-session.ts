import type { AuthUser } from "@osutourney/api-client"
import { env } from "@/lib/env"

declare global {
  interface Window {
    __otSession?: Promise<Response | null>
  }
}

/** Runs in `<head>`: the session question leaves with the page instead of after its scripts load. */
export const earlySessionScript = `window.__otSession=fetch(${JSON.stringify(
  `${env.NEXT_PUBLIC_API_URL.replace(/\/$/, "")}/auth/me`,
)},{credentials:"include"}).catch(function(){return null});`

export type EarlySession = { user: AuthUser | null }

/**
 * Answer of the request started in `<head>`, once per page load. `null` means it settled nothing
 * (failed, or the access cookie expired and must be renewed): ask again the normal way.
 */
export async function takeEarlySession(): Promise<EarlySession | null> {
  const pending = window.__otSession
  window.__otSession = undefined
  const response = await pending
  if (!response) return null
  try {
    const body: unknown = await response.json()
    if (response.ok) return { user: body as AuthUser }
    const noSession =
      response.status === 401 &&
      typeof body === "object" &&
      body !== null &&
      "code" in body &&
      body.code === "NO_SESSION"
    return noSession ? { user: null } : null
  } catch (error) {
    console.warn("early session answer unreadable", error)
    return null
  }
}
