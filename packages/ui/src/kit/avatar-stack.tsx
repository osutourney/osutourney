"use client"

import { Avatar, AvatarFallback, AvatarImage } from "../components/avatar"
import { cn } from "../lib/cn"

export type AvatarStackPerson = {
  name: string
  avatar?: string | null
  /** Tooltip text; defaults to the name (e.g. "name · Host"). */
  label?: string
}

export type AvatarStackProps = {
  people: AvatarStackPerson[]
  /** Real head count; anything above `people.length` shows as "+N". */
  total?: number
  className?: string
  /** Names the group for screen readers (e.g. "Staff"). */
  "aria-label"?: string
}

/** Overlapping avatars with a "+N" remainder. */
export function AvatarStack({ people, total, className, "aria-label": ariaLabel }: AvatarStackProps) {
  if (!people.length) return null
  const extra = Math.max(0, (total ?? people.length) - people.length)
  return (
    <ul className={cn("kit-avatar-stack", className)} aria-label={ariaLabel}>
      {people.map((person) => (
        <li key={person.name} title={person.label ?? person.name}>
          <Avatar className="kit-avatar-stack__avatar">
            <AvatarImage src={person.avatar ?? undefined} alt={person.label ?? person.name} />
            <AvatarFallback>{person.name.slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
        </li>
      ))}
      {extra > 0 ? <li className="kit-avatar-stack__more">+{extra}</li> : null}
    </ul>
  )
}
