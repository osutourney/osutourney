import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"

export type SectionHeaderProps = Omit<ComponentPropsWithoutRef<"div">, "title" | "children"> & {
  title: ReactNode
  description?: ReactNode
  icon?: ReactNode
  /** Beside the title: how many there are, a status… */
  badge?: ReactNode
  actions?: ReactNode
}

/** Title of a part of a page. Inside a panel use `Section` or `Panel.Header`. */
export function SectionHeader({ title, description, icon, badge, actions, className, ...props }: SectionHeaderProps) {
  return (
    <div {...props} className={cn("kit-section-header", className)}>
      <div className="kit-section-header__copy">
        <div className="kit-section-header__heading">
          {icon}
          <h2 className="kit-heading kit-heading--3">{title}</h2>
          {badge}
        </div>
        {description ? <p className="kit-text kit-text--muted">{description}</p> : null}
      </div>
      {actions ? <div className="kit-section-header__actions">{actions}</div> : null}
    </div>
  )
}
