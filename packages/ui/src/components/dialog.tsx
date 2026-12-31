"use client"

import type { ReactNode } from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"
import { cn, type ClassValue } from "../lib/cn"
import { useUiLabels } from "../lib/ui-labels"
import { useUiPortalContainer } from "../lib/portal-container"
import { Button } from "./button"
import { WindowHandles } from "../feedback/movable"
import { SurfaceSound } from "../feedback/surface"

export function Dialog({
  disablePointerDismissal,
  ...props
}: DialogPrimitive.Root.Props) {
  return (
    <DialogPrimitive.Root
      data-slot="dialog"
      disablePointerDismissal={disablePointerDismissal}
      {...props}
    />
  )
}

export function DialogTrigger(props: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

export function DialogClose(props: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn("dialog-overlay", className as ClassValue)}
      {...props}
    />
  )
}

export function DialogContent({
  className,
  children,
  showCloseButton = true,
  size = "default",
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  size?: "default" | "sm" | "lg" | "xl"
}) {
  const uiLabels = useUiLabels()
  return (
    <DialogPrimitive.Portal container={useUiPortalContainer()}>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "dialog",
          size !== "default" && `dialog--${size}`,
          className as ClassValue,
        )}
        {...props}
      >
        <SurfaceSound kind="dialog" />
        {children}
        <WindowHandles />
        {showCloseButton ? (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="dialog__close"
            render={<Button variant="ghost" size="icon-sm" aria-label={uiLabels.close} />}
          >
            <IconX className="icon" />
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  )
}

export function DialogTitle({
  className,
  ...props
}: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("dialog__title", className as ClassValue)}
      {...props}
    />
  )
}

export function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("dialog__description", className as ClassValue)}
      {...props}
    />
  )
}

export function DialogHeader({
  className,
  children,
}: {
  className?: string
  children?: ReactNode
}) {
  return <div className={cn("kit-stack kit-stack--tight", className)}>{children}</div>
}
