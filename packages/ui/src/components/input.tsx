"use client"

import type { ComponentProps } from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "../lib/cn"

export function Input({
  className,
  type,
  inputSize = "default",
  size: _nativeSize,
  ...props
}: Omit<ComponentProps<"input">, "size"> & {
  inputSize?: "default" | "sm" | "lg" | "flush"
  /** @deprecated use inputSize — avoided clash with native input size */
  size?: "default" | "sm" | "lg" | "flush"
}) {
  const resolved = inputSize !== "default" ? inputSize : (_nativeSize ?? "default")
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "input",
        resolved === "sm" && "input--sm",
        resolved === "lg" && "input--lg",
        resolved === "flush" && "input--flush",
        className,
      )}
      {...props}
    />
  )
}
