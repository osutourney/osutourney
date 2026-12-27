import { IconFile } from "@tabler/icons-react"
import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"

export type FileLinkProps = Omit<ComponentPropsWithoutRef<"a">, "children"> & {
  name: string
  size?: ReactNode
  /** Preview in place of the icon. */
  image?: string | null
  icon?: ReactNode
}

/** A file to open; without `href`, only its name. */
export function FileLink({ name, size, image, icon, className, ...props }: FileLinkProps) {
  const Root = props.href ? "a" : "span"
  return (
    <Root {...props} className={cn("kit-file", className)}>
      {image ? (
        <img className="kit-file__preview" src={image} alt="" loading="lazy" />
      ) : (
        <span className="kit-file__icon">{icon ?? <IconFile className="icon" aria-hidden />}</span>
      )}
      <span className="kit-file__name">{name}</span>
      {size ? <span className="kit-file__size">{size}</span> : null}
    </Root>
  )
}
