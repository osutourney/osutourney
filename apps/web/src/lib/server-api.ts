import { env } from "./env"

/**
 * Public/server fetch — no browser cookies. Use for SEO metadata and RSC public pages.
 * Auth-bound dashboard data stays on the client (`apiGet` / `apiSend`).
 */
export async function serverApiGet<T>(
  path: string,
  init?: { revalidate?: number | false; tags?: string[] },
): Promise<T> {
  const revalidate = init?.revalidate ?? 60
  const res = await fetch(`${env.NEXT_PUBLIC_API_URL}${path}`, {
    headers: { Accept: "application/json" },
    next:
      revalidate === false
        ? { revalidate: 0 }
        : { revalidate, tags: init?.tags },
  })
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`)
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
  const res = await fetch(`${env.NEXT_PUBLIC_API_URL}${path}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    next:
      revalidate === false
        ? { revalidate: 0 }
        : { revalidate },
  })
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`)
  }
  return res.json() as Promise<T>
}
