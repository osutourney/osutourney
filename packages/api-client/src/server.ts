import { createApiClient, type ApiClient, type ApiClientOptions } from "./client"

export type ServerClientOptions = ApiClientOptions & {
  cookieHeader?: string | null
}

/** RSC / Route Handler client that forwards the incoming Cookie header to the API. */
export function createServerApiClient(options: ServerClientOptions): ApiClient {
  const headers = new Headers(options.headers)
  if (options.cookieHeader) headers.set("Cookie", options.cookieHeader)
  return createApiClient({
    ...options,
    headers,
    credentials: options.credentials ?? "include",
  })
}
