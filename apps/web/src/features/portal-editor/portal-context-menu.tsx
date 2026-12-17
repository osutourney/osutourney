"use client"

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@osutourney/ui"
import {
  IconArrowDown,
  IconArrowUp,
  IconCopy,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import type { ReactNode } from "react"

type TFn = (key: string, vars?: Record<string, string | number>) => string

/** Run after the context menu finishes closing so Dialog/prompt focus does not race. */
function afterMenuClose(action: () => void) {
  window.setTimeout(action, 0)
}

export function PortalContextMenuShell({
  children,
  label,
  menu,
}: {
  children: ReactNode
  label?: string
  menu: ReactNode
}) {
  if (menu == null) return <>{children}</>

  return (
    <ContextMenu>
      <ContextMenuTrigger className="portal-editor__ctx-trigger">
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="portal-editor__ctx-menu">
        {label ? <ContextMenuLabel>{label}</ContextMenuLabel> : null}
        {menu}
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function BlockContextMenuItems({
  t,
  canMoveUp,
  canMoveDown,
  onSelect,
  onRename,
  onDetach,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
}: {
  t: TFn
  canMoveUp: boolean
  canMoveDown: boolean
  onSelect?: () => void
  onRename?: () => void
  onDetach?: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  return (
    <>
      {onSelect ? (
        <ContextMenuItem
          onClick={() => {
            afterMenuClose(onSelect)
          }}
        >
          {t("dashboard:portal.ctxSelect")}
        </ContextMenuItem>
      ) : null}
      {onRename ? (
        <ContextMenuItem onClick={() => afterMenuClose(onRename)}>
          <IconPencil size={16} aria-hidden />
          {t("dashboard:portal.ctxRename")}
        </ContextMenuItem>
      ) : null}
      {onDetach ? (
        <ContextMenuItem onClick={() => afterMenuClose(onDetach)}>
          <IconCopy size={16} aria-hidden />
          {t("dashboard:portal.detachInstance")}
        </ContextMenuItem>
      ) : null}
      <ContextMenuItem disabled={!canMoveUp} onClick={() => afterMenuClose(onMoveUp)}>
        <IconArrowUp size={16} aria-hidden />
        {t("dashboard:portal.moveUp")}
      </ContextMenuItem>
      <ContextMenuItem disabled={!canMoveDown} onClick={() => afterMenuClose(onMoveDown)}>
        <IconArrowDown size={16} aria-hidden />
        {t("dashboard:portal.moveDown")}
      </ContextMenuItem>
      <ContextMenuItem onClick={() => afterMenuClose(onDuplicate)}>
        <IconCopy size={16} aria-hidden />
        {t("dashboard:portal.duplicate")}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onClick={() => afterMenuClose(onDelete)}>
        <IconTrash size={16} aria-hidden />
        {t("dashboard:portal.deleteBlock")}
      </ContextMenuItem>
    </>
  )
}

export function LibraryContextMenuItems({
  t,
  onAdd,
  onAddInside,
  canAddInside,
}: {
  t: TFn
  onAdd: () => void
  onAddInside?: () => void
  canAddInside?: boolean
}) {
  return (
    <>
      <ContextMenuItem onClick={() => afterMenuClose(onAdd)}>
        <IconPlus size={16} aria-hidden />
        {t("dashboard:portal.ctxAddToPage")}
      </ContextMenuItem>
      {onAddInside ? (
        <ContextMenuItem
          disabled={!canAddInside}
          onClick={() => afterMenuClose(onAddInside)}
        >
          <IconPlus size={16} aria-hidden />
          {t("dashboard:portal.ctxAddInside")}
        </ContextMenuItem>
      ) : null}
    </>
  )
}

export function PageContextMenuItems({
  t,
  canMoveUp,
  canMoveDown,
  canDelete,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
}: {
  t: TFn
  canMoveUp: boolean
  canMoveDown: boolean
  canDelete: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  return (
    <>
      <ContextMenuItem disabled={!canMoveUp} onClick={() => afterMenuClose(onMoveUp)}>
        <IconArrowUp size={16} aria-hidden />
        {t("dashboard:portal.movePageUp")}
      </ContextMenuItem>
      <ContextMenuItem disabled={!canMoveDown} onClick={() => afterMenuClose(onMoveDown)}>
        <IconArrowDown size={16} aria-hidden />
        {t("dashboard:portal.movePageDown")}
      </ContextMenuItem>
      <ContextMenuItem onClick={() => afterMenuClose(onDuplicate)}>
        <IconCopy size={16} aria-hidden />
        {t("dashboard:portal.duplicatePage")}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem
        variant="destructive"
        disabled={!canDelete}
        onClick={() => afterMenuClose(onDelete)}
      >
        <IconTrash size={16} aria-hidden />
        {t("dashboard:portal.deletePage")}
      </ContextMenuItem>
    </>
  )
}
