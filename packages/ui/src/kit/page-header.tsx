import { IconArrowLeft } from "@tabler/icons-react"
import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { buttonVariants } from "../lib/button-variants"
import { cn } from "../lib/cn"

export type PageHeaderProps = Omit<ComponentPropsWithoutRef<"header">, "title" | "children"> & {
  title: ReactNode
  /** Short section name above the title, in the accent of its `data-accent`. */
  kicker?: ReactNode
  description?: ReactNode
  /** Buttons at the end. */
  actions?: ReactNode
  /** Picture or icon before the title. */
  media?: ReactNode
  /** Link to the list this page belongs to, above the title. */
  back?: { href: string; label: ReactNode }
}

export function PageHeader({ title, kicker, description, actions, media, back, className, ...props }: PageHeaderProps) {
  return (
    <header {...props} className={cn("page-header", Boolean(actions) && "page-header--row", className)}>
      <div className="page-header__copy">
        {back ? (
          <a className={buttonVariants({ variant: "ghost", size: "sm", className: "page-header__back" })} href={back.href}>
            <IconArrowLeft aria-hidden />
            {back.label}
          </a>
        ) : null}
        {kicker ? <p className="page-kicker">{kicker}</p> : null}
        {media ? (
          <div className="page-header__heading">
            {media}
            <h1 className="page-title">{title}</h1>
          </div>
        ) : (
          <h1 className="page-title">{title}</h1>
        )}
        {description ? <p className="page-desc">{description}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  )
}
