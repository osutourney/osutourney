"use client"

/**
 * No-op: entity `id` is already the public numeric key (no sid/UUID rewrite).
 */
export function useCanonicalPublicRoute(_opts: {
  tournament?: Record<string, unknown> | null
  edition?: Record<string, unknown> | null
}) {
  void _opts
}
