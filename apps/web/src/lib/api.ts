import { authApi, createApiClient, createAuthedRequest } from "@osutourney/api-client"
import { env } from "./env"

export const api = createApiClient({
  baseUrl: env.NEXT_PUBLIC_API_URL,
  credentials: "include",
})

export const request = createAuthedRequest(api)
export const auth = authApi(api)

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
