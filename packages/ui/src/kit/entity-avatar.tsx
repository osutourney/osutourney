import type { ComponentPropsWithoutRef } from "react"
import { cn } from "../lib/cn"

export type EntityAvatarProps = Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  /** Who or what it is: gives the initial shown without a picture. */
  name: string
  src?: string | null
  size?: "xs" | "sm" | "md" | "lg" | "xl"
  shape?: "circle" | "square"
}

/**
 * Picture of a person, team or tournament, or its initial. Unlike `Avatar`, the picture is in the
 * HTML of the server, so it shows before the page hydrates. The name is expected beside it.
 */
export function EntityAvatar({ name, src, size = "md", shape = "circle", className, ...props }: EntityAvatarProps) {
  return (
    <span
      {...props}
      aria-hidden
      className={cn("avatar", size !== "md" && `avatar--${size}`, shape === "square" && "avatar--square", className)}
    >
      {src ? (
        <img className="avatar__image" src={src} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="avatar__fallback">{name.trim().slice(0, 1).toUpperCase() || "?"}</span>
      )}
    </span>
  )
}
