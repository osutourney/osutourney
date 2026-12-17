"use client"

import {
  AvatarGroup,
  AvatarGroupCount,
  cn,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@osutourney/ui"
import { EntityThumb } from "@/components/entity-thumb"
import type { PresenceViewer } from "@/features/realtime/use-realtime-presence"
import "./realtime-presence-avatars.css"

type RealtimePresenceAvatarsProps = {
  viewers: PresenceViewer[]
  max?: number
  className?: string
}

/** Compact viewer stack for workspace/sheet shells. */
export function RealtimePresenceAvatars({
  viewers,
  max = 5,
  className,
}: RealtimePresenceAvatarsProps) {
  if (!viewers.length) return null
  const visible = viewers.slice(0, max)
  const overflow = viewers.length - visible.length
  const label = viewers.map((viewer) => viewer.name).join(", ")

  return (
    <TooltipProvider>
      <AvatarGroup className={cn("presence-avatars", className)} aria-label={label}>
        {visible.map((viewer) => (
          <Tooltip key={viewer.userId}>
            <TooltipTrigger render={<span className="presence-avatars__trigger" />}>
              <EntityThumb kind="avatar" name={viewer.name} src={viewer.avatarUrl} />
            </TooltipTrigger>
            <TooltipContent>{viewer.name}</TooltipContent>
          </Tooltip>
        ))}
        {overflow > 0 ? (
          <AvatarGroupCount className="presence-avatars__count">+{overflow}</AvatarGroupCount>
        ) : null}
      </AvatarGroup>
    </TooltipProvider>
  )
}
