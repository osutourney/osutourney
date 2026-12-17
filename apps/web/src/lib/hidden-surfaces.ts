/**
 * Surfaces that stay in the codebase (routes, endpoints, data) but are hidden
 * from the dashboard until they are reviewed. Flip a flag to bring one back:
 * navigation and the route guard both read this single source.
 */
export const HIDDEN_SURFACES = {
  reveals: true,
  portalEditor: false,
} as const

export type HiddenSurface = keyof typeof HIDDEN_SURFACES

export function isSurfaceHidden(surface: HiddenSurface): boolean {
  return HIDDEN_SURFACES[surface]
}
