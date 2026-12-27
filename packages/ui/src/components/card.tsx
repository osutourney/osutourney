import * as React from "react"
import { cn } from "../lib/cn"

function Card({
  className,
  size = "default",
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  size?: "default" | "sm"
  variant?: "default" | "flush" | "bordered" | "elevated" | "flat"
}) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        "card",
        size === "sm" && "card--sm",
        variant !== "default" && `card--${variant}`,
        className,
      )}
      {...props}
    />
  )
}

function CardHeader({
  className,
  row,
  ...props
}: React.ComponentProps<"div"> & { row?: boolean }) {
  return (
    <div
      data-slot="card-header"
      className={cn("card__header", row && "card__header--row", className)}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("card__title", className)} {...props} />
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-description" className={cn("card__description", className)} {...props} />
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-action" className={cn("card__action", className)} {...props} />
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("card__content", className)} {...props} />
}

function CardFooter({
  className,
  border,
  ...props
}: React.ComponentProps<"div"> & { border?: boolean }) {
  return (
    <div
      data-slot="card-footer"
      className={cn("card__footer", border && "card__footer--border", className)}
      {...props}
    />
  )
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent }
