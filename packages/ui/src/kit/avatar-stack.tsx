"use client"

import { Avatar, AvatarFallback, AvatarImage } from "../components/avatar"
import { cn } from "../lib/cn"

export type AvatarStackPerson = { name: string; avatar?: string | null }

export type AvatarStackProps = {
  people: AvatarStackPerson[]
  /** Real head count; anything above `people.length` shows as "+N". */
  total?: number
  className?: string
}

/** Overlapping avatars with a "+N" remainder. */
export function AvatarStack({ people, total, className }: AvatarStackProps) {
  if (!people.length) return null
  const extra = Math.max(0, (total ?? people.length) - people.length)
  return (
    <ul className={cn("kit-avatar-stack", className)}>
      {people.map((person) => (
        <li key={person.name} title={person.name}>
          <Avatar className="kit-avatar-stack__avatar">
            <AvatarImage src={person.avatar ?? undefined} alt="" />
            <AvatarFallback>{person.name.slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
        </li>
      ))}
      {extra > 0 ? <li className="kit-avatar-stack__more">+{extra}</li> : null}
    </ul>
  )
}
