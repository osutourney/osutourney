"use client"

import { IconButton, Tooltip, TooltipContent, TooltipTrigger, type IconButtonProps } from "@osutourney/ui"

/** An action an icon already says: the label is its accessible name and tooltip. */
export function IconAction({
  label,
  variant = "ghost",
  children,
  ...props
}: Omit<IconButtonProps, "aria-label"> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<IconButton {...props} variant={variant} aria-label={label} />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
