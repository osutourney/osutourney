import { ApiError } from "./errors"

export type ApiClientOptions = {
  baseUrl: string
  /** Default `include` for cookie sessions against the API host. */
  credentials?: RequestCredentials
  /** Extra headers merged into every request. */
  headers?: HeadersInit
  /** Optional fetch implementation (tests / SSR). */
  fetch?: typeof fetch
  /**
   * Origin sent on cookie-mutating auth calls (refresh/logout CSRF).
   * Defaults to `globalThis.location.origin` in browsers.
   */
  origin?: string
}

export type RequestOptions = {
  method?: string
  headers?: HeadersInit
  body?: unknown
  signal?: AbortSignal
  /** Override credentials for one call. */
  credentials?: RequestCredentials
}

export type ApiClient = {
  baseUrl: string
  request: <T>(path: string, options?: RequestOptions) => Promise<T>
  get: <T>(path: string, options?: Omit<RequestOptions, "method" | "body">) => Promise<T>
  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) => Promise<T>
  put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) => Promise<T>
  patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) => Promise<T>
  delete: <T>(path: string, options?: Omit<RequestOptions, "method" | "body">) => Promise<T>
}

function joinUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//.test(path)) return path
  const base = baseUrl.replace(/\/$/, "")
  const suffix = path.startsWith("/") ? path : `/${path}`
  return `${base}${suffix}`
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.includes("application/json")) {
    return response.json()
  }
  const text = await response.text()
  return text.length ? text : undefined
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const {
    baseUrl,
    credentials = "include",
    headers: defaultHeaders,
    fetch: fetchImpl = globalThis.fetch.bind(globalThis),
    origin:
      originOption = typeof globalThis.location !== "undefined"
        ? globalThis.location.origin
        : undefined,
  } = options

  async function request<T>(path: string, requestOptions: RequestOptions = {}): Promise<T> {
    const headers = new Headers(defaultHeaders)
    if (requestOptions.headers) {
      new Headers(requestOptions.headers).forEach((value, key) => {
        headers.set(key, value)
      })
    }

    const isAuthMutation =
      path.includes("/auth/discord/refresh") || path.includes("/auth/discord/logout")
    if (isAuthMutation && originOption && !headers.has("Origin")) {
      headers.set("Origin", originOption)
    }

    let body: BodyInit | undefined
    if (requestOptions.body !== undefined) {
      if (
        typeof requestOptions.body === "string" ||
        requestOptions.body instanceof FormData ||
        requestOptions.body instanceof Blob
      ) {
        body = requestOptions.body
      } else {
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json")
        }
        body = JSON.stringify(requestOptions.body)
      }
    }

    const response = await fetchImpl(joinUrl(baseUrl, path), {
      method: requestOptions.method ?? (body ? "POST" : "GET"),
      headers,
      body,
      credentials: requestOptions.credentials ?? credentials,
      signal: requestOptions.signal,
    })

    const parsed = await parseBody(response)
    if (!response.ok) {
      const message =
        typeof parsed === "object" &&
        parsed !== null &&
        "message" in parsed &&
        typeof (parsed as { message: unknown }).message === "string"
          ? (parsed as { message: string }).message
          : `HTTP ${response.status}`
      throw new ApiError(message, response.status, parsed)
    }

    return parsed as T
  }

  return {
    baseUrl,
    request,
    get: (path, opts) => request(path, { ...opts, method: "GET" }),
    post: (path, body, opts) => request(path, { ...opts, method: "POST", body }),
    put: (path, body, opts) => request(path, { ...opts, method: "PUT", body }),
    patch: (path, body, opts) => request(path, { ...opts, method: "PATCH", body }),
    delete: (path, opts) => request(path, { ...opts, method: "DELETE" }),
  }
}
