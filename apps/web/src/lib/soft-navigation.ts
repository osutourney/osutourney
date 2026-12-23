type Here = Pick<Location, "origin" | "pathname" | "search" | "href">

const LOCALIZED = /^\/(es|en)(\/|$)/

/** Path of a page of this site, or null when the browser must follow the address itself. */
function sitePath(address: string, here: Here): string | null {
  let url: URL
  try {
    url = new URL(address, here.href)
  } catch {
    return null
  }
  if (url.origin !== here.origin || !LOCALIZED.test(url.pathname)) return null
  // Same page with a fragment: the browser scrolls.
  if (url.hash && url.pathname === here.pathname && url.search === here.search) return null
  return `${url.pathname}${url.search}${url.hash}`
}

export function softLinkHref(
  anchor: Pick<HTMLAnchorElement, "getAttribute" | "hasAttribute"> | null,
  here: Here,
): string | null {
  const href = anchor?.getAttribute("href")
  if (!anchor || !href || anchor.hasAttribute("download")) return null
  const target = anchor.getAttribute("target")
  return target && target !== "_self" ? null : sitePath(href, here)
}

/** Address a GET form leads to; empty fields are left out. */
export function softFormHref(form: HTMLFormElement, submitter: HTMLElement | null, here: Here): string | null {
  if (form.method !== "get" || (form.target && form.target !== "_self")) return null
  const path = sitePath(form.getAttribute("action") || here.pathname, here)
  if (!path) return null
  const query = new URLSearchParams()
  for (const [name, value] of new FormData(form, submitter)) {
    if (typeof value === "string" && value) query.append(name, value)
  }
  const [base] = path.split(/[?#]/)
  return query.size ? `${base}?${query}` : (base ?? path)
}
