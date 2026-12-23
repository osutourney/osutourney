import { headers } from "next/headers"
import { env } from "./env"

/**
 * The API as this server reaches it. In production `API_INTERNAL_URL` names it inside the
 * Swarm network: the public URL would leave through Cloudflare and come back on every read.
 */
const apiUrl = () => process.env.API_INTERNAL_URL?.replace(/\/$/, "") || env.NEXT_PUBLIC_API_URL

/**
 * Identifies this server to the API rate limit (`apps/api/src/rate-limit.ts`). Uncached reads
 * also carry the visitor's proxy headers, so each visitor has their own limit; cached reads must
 * not, because headers are part of the cache key and the answer is shared by everyone.
 */
async function identityHeaders(revalidate: number | false): Promise<Record<string, string>> {
  const token = process.env.WEB_API_TOKEN
  if (!token) return {}
  const out: Record<string, string> = { "x-web-token": token }
  if (revalidate !== false) return out
  const incoming = await headers()
  const forwardedFor = incoming.get("x-forwarded-for")
  const cfIp = incoming.get("cf-connecting-ip")
  if (forwardedFor) out["x-visitor-forwarded-for"] = forwardedFor
  if (cfIp) out["x-visitor-cf-ip"] = cfIp
  return out
}

export class ServerApiError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`API ${status}: ${path}`)
    this.name = "ServerApiError"
  }
}

/** The API answered that the thing does not exist (or is not public), as opposed to failing. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ServerApiError && error.status === 404
}

/**
 * Public/server fetch — no browser cookies. Use for SEO metadata and RSC public pages.
 * Auth-bound dashboard data stays on the client (`apiGet` / `apiSend`).
 */
export async function serverApiGet<T>(
  path: string,
  init?: { revalidate?: number | false; tags?: string[] },
): Promise<T> {
  const revalidate = init?.revalidate ?? 60
  const res = await fetch(`${apiUrl()}${path}`, {
    headers: { Accept: "application/json", ...(await identityHeaders(revalidate)) },
    next:
      revalidate === false
        ? { revalidate: 0 }
        : { revalidate, tags: init?.tags },
  })
  if (!res.ok) {
    throw new ServerApiError(res.status, path)
  }
  return res.json() as Promise<T>
}

export async function serverApiSend<T>(
  path: string,
  method: string,
  body?: unknown,
  init?: { revalidate?: number | false },
): Promise<T> {
  const revalidate = init?.revalidate ?? 60
  const res = await fetch(`${apiUrl()}${path}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(await identityHeaders(revalidate)),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    next:
      revalidate === false
        ? { revalidate: 0 }
        : { revalidate },
  })
  if (!res.ok) {
    throw new ServerApiError(res.status, path)
  }
  return res.json() as Promise<T>
}
