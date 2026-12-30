import { authApi, createApiClient, createAuthedRequest, isApiError } from "@osutourney/api-client"
import { env } from "./env"

export const api = createApiClient({
  baseUrl: env.NEXT_PUBLIC_API_URL,
  credentials: "include",
})

const authed = createAuthedRequest(api)
export const auth = authApi(api)

/** Raised when an action needs a linked Discord; `DiscordRequiredDialog` answers it. */
export const DISCORD_REQUIRED_EVENT = "osutourney:discord-required"

export const request: typeof authed = async (path, options) => {
  try {
    return await authed(path, options)
  } catch (error) {
    // Only an action asks: exploring the site never interrupts anyone.
    const writes = options?.method != null && options.method !== "GET"
    const code = isApiError(error) ? (error.body as { code?: string } | null | undefined)?.code : undefined
    if (writes && code === "DISCORD_REQUIRED" && typeof window !== "undefined") {
      window.dispatchEvent(new Event(DISCORD_REQUIRED_EVENT))
    }
    throw error
  }
}

export async function apiGet<T>(path: string): Promise<T> {
  return request<T>(path, { method: "GET" })
}

export async function apiSend<T>(
  path: string,
  method: string,
  body?: unknown,
): Promise<T> {
  return request<T>(path, { method, body })
}
