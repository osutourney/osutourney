"use client"

import { Button, type ButtonProps } from "../components/button"
import { cn } from "../lib/cn"
import { EntityAvatar } from "./entity-avatar"

export type TeamSide = "red" | "blue"
export type DraftTeam = { name: string; logo?: string | null }
export type DraftTeams = Record<TeamSide, DraftTeam>

/** A team by its side color, picture and name: the color is never the only cue. */
export function TeamTag({ team, side }: { team: DraftTeam; side: TeamSide }) {
  return (
    <span className={cn("team-tag", `team-side--${side}`)}>
      <EntityAvatar name={team.name} src={team.logo} size="xs" />
      <span className="team-tag__name">{team.name}</span>
    </span>
  )
}

export function TeamButton({
  team,
  side,
  label,
  pressed,
  className,
  ...props
}: Omit<ButtonProps, "children" | "variant"> & {
  team: DraftTeam
  side: TeamSide
  /** Replaces the team name, e.g. "Red wins". */
  label?: string
  pressed?: boolean
}) {
  return (
    <Button
      size="sm"
      {...props}
      variant="outline"
      aria-pressed={pressed}
      className={cn("team-button", `team-side--${side}`, pressed && "is-pressed", className as string | undefined)}
    >
      <EntityAvatar name={team.name} src={team.logo} size="xs" />
      <span>{label ?? team.name}</span>
    </Button>
  )
}
