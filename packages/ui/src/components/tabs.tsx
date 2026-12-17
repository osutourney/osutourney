"use client"

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cn, type ClassValue } from "../lib/cn"

export function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn("tabs", className as ClassValue)}
      {...props}
    />
  )
}

export function TabsList({
  className,
  full,
  ...props
}: TabsPrimitive.List.Props & { full?: boolean }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "tabs__list",
        full && "tabs__list--full",
        className as ClassValue,
      )}
      {...props}
    />
  )
}

export function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn("tabs__trigger", className as ClassValue)}
      {...props}
    />
  )
}

export function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("tabs__content", className as ClassValue)}
      {...props}
    />
  )
}
