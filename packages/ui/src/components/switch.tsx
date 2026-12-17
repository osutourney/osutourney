"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"
import { cn, type ClassValue } from "../lib/cn"

/** On/off toggle (settings rows such as modules or "Enable Free Mod"). */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root data-slot="switch" className={cn("switch", className as ClassValue)} {...props}>
      <SwitchPrimitive.Thumb data-slot="switch-thumb" className="switch__thumb" />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
