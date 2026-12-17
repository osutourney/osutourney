/** Optional portal host (e.g. themed edition root). Default: document body via Base UI. */
let portalHost: HTMLElement | null | undefined

export function setUiPortalContainer(el: HTMLElement | null | undefined) {
  portalHost = el
}

export function uiPortalContainer(): HTMLElement | undefined {
  if (typeof document === "undefined") return undefined
  return portalHost ?? undefined
}
