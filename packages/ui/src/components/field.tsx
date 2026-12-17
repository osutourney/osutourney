import type { ComponentProps, ReactNode } from "react"
import { useMemo } from "react"
import { cn } from "../lib/cn"
import { Label } from "./label"
import { Separator } from "./separator"

type FieldOrientation = "vertical" | "horizontal"

export function Field({
  className,
  orientation = "vertical",
  ...props
}: ComponentProps<"div"> & { orientation?: FieldOrientation }) {
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn(
        "field",
        orientation === "horizontal" && "field--horizontal",
        className,
      )}
      {...props}
    />
  )
}

export function FieldGroup({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="field-group" className={cn("field-group", className)} {...props} />
}

export function FieldSet({ className, ...props }: ComponentProps<"fieldset">) {
  return <fieldset data-slot="field-set" className={cn("field-set", className)} {...props} />
}

export function FieldLegend({ className, ...props }: ComponentProps<"legend">) {
  return <legend data-slot="field-legend" className={cn("field__legend", className)} {...props} />
}

export function FieldContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="field-content" className={cn("field__content", className)} {...props} />
}

export function FieldLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return <Label data-slot="field-label" className={className} {...props} />
}

export function FieldDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p data-slot="field-description" className={cn("field__description", className)} {...props} />
  )
}

export function FieldError({
  className,
  children,
  errors,
  ...props
}: ComponentProps<"div"> & {
  errors?: Array<{ message?: string } | undefined>
}) {
  const content = useMemo(() => {
    if (children) return children
    if (!errors?.length) return null
    const unique = [...new Map(errors.map((e) => [e?.message, e])).values()]
    if (unique.length === 1) return unique[0]?.message
    return (
      <ul className="field__error-list">
        {unique.map((error, i) =>
          error?.message ? <li key={i}>{error.message}</li> : null,
        )}
      </ul>
    )
  }, [children, errors])

  if (!content) return null
  return (
    <div role="alert" data-slot="field-error" className={cn("field__error", className)} {...props}>
      {content}
    </div>
  )
}

export function FieldSeparator({
  children,
  className,
  ...props
}: ComponentProps<"div"> & { children?: ReactNode }) {
  return (
    <div data-slot="field-separator" className={cn("field__separator", className)} {...props}>
      <Separator className="field__separator-line" />
      {children ? <span className="field__separator-content">{children}</span> : null}
    </div>
  )
}
