"use client"

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  ListRow,
  cn,
} from "@osutourney/ui"
import {
  IconArrowRight,
  IconBroadcast,
  IconListDetails,
  IconMenu2,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { Fragment, type ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./list-row.css"

export { ListRow }
export type RowMetric = { label: string; value: ReactNode }

export type RowAction = {
  key: string
  label: string
  href?: string
  onSelect?: () => void
  destructive?: boolean
  /** Rendered after a separator. */
  separated?: boolean
  /** Button look when the action is shown inline (≤2 actions). */
  variant?: "default" | "outline" | "ghost" | "secondary" | "destructive"
}

/** Actions whose icon says it all: inline they drop the text and keep it as tooltip. */
const ACTION_ICONS: Record<string, typeof IconPencil> = {
  delete: IconTrash,
  edit: IconPencil,
  meta: IconPencil,
  open: IconArrowRight,
  rundown: IconListDetails,
  stream: IconBroadcast,
}

/** Overflow menu for a row; renders nothing without actions.
 * With 1–2 actions, shows labelled buttons instead of a hamburger. */
export function RowMenu({
  actions,
  label,
  icon,
  className,
  forceMenu = false,
}: {
  actions: RowAction[]
  /** When set, shows a labelled trigger instead of the icon-only row menu. */
  label?: string
  icon?: ReactNode
  className?: string
  /** Always use the dropdown, even with 1–2 actions. */
  forceMenu?: boolean
}) {
  const { t } = useSiteI18n()
  if (actions.length === 0) return null

  if (!forceMenu && actions.length <= 2) {
    return (
      <span className={cn("row-menu row-menu--inline", className)}>
        {actions.map((action) => {
          const Icon = ACTION_ICONS[action.key]
          return Icon ? (
            <IconButton
              key={action.key}
              variant="ghost"
              aria-label={action.label}
              render={action.href ? <Link href={action.href} /> : undefined}
              onClick={action.onSelect}
            >
              <Icon aria-hidden />
            </IconButton>
          ) : (
          <Button
            key={action.key}
            size="sm"
            variant={
              action.variant ??
              (action.destructive ? "destructive" : "outline")
            }
            render={action.href ? <Link href={action.href} /> : undefined}
            onClick={action.onSelect}
          >
            {action.label}
          </Button>
          )
        })}
      </span>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size={label ? "sm" : "icon"}
            variant="outline"
            className={cn(label && "row-menu__labeled", className)}
            aria-label={label ?? t("dashboard:list.rowActions")}
          />
        }
      >
        {icon ?? <IconMenu2 size={16} aria-hidden />}
        {label ? <span>{label}</span> : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => {
          const Icon = ACTION_ICONS[action.key]
          return (
          <Fragment key={action.key}>
            {action.separated ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              variant={action.destructive ? "destructive" : undefined}
              render={action.href ? <Link href={action.href} /> : undefined}
              onClick={action.onSelect}
            >
              {Icon ? <Icon size={16} aria-hidden /> : null}
              {action.label}
            </DropdownMenuItem>
          </Fragment>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
