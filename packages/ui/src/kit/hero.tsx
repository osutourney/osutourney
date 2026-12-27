import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"
import { EntityAvatar } from "./entity-avatar"

export type HeroProps = Omit<ComponentPropsWithoutRef<"section">, "title"> & {
  title?: string
  description?: ReactNode
  /** Cover behind the text; without it, a wash of the brand color. */
  image?: string | null
  logo?: string | null
  /** `sm` is a band inside a page: its title is an `h2`. */
  size?: "sm" | "md" | "lg"
  /** Buttons and facts under the text. */
  children?: ReactNode
}

/** Cover of a page: picture, logo, title, lead and its main actions. */
export function Hero({ title, description, image, logo, size = "md", className, children, ...props }: HeroProps) {
  const Title = size === "sm" ? "h2" : "h1"
  return (
    <section {...props} className={cn("kit-hero", `kit-hero--${size}`, className)}>
      {image ? <img className="kit-hero__art" src={image} alt="" /> : null}
      <div className="kit-hero__veil" />
      <div className="kit-hero__body">
        {logo ? <EntityAvatar name={title ?? ""} src={logo} size="xl" /> : null}
        {title ? <Title className="kit-hero__title">{title}</Title> : null}
        {description ? <p className="kit-hero__lead">{description}</p> : null}
        {children ? <div className="kit-hero__content">{children}</div> : null}
      </div>
    </section>
  )
}
