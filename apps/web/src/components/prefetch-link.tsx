"use client"

import Link from "next/link"
import type { ComponentProps } from "react"
import { usePrefetch } from "@/hooks/use-soft-navigation"

/**
 * `<Link>` that loads its page when the pointer or the focus reaches it. For menus: a plain `<Link>`
 * asks the server for every entry as soon as the menu is on screen.
 */
export function PrefetchLink({ href, onPointerEnter, onPointerLeave, onFocus, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const prefetch = usePrefetch()
  return (
    <Link
      {...props}
      prefetch={false}
      href={href}
      onPointerEnter={(event) => {
        prefetch(href)
        onPointerEnter?.(event)
      }}
      onPointerLeave={(event) => {
        prefetch(null)
        onPointerLeave?.(event)
      }}
      onFocus={(event) => {
        prefetch(href)
        onFocus?.(event)
      }}
    />
  )
}
