"use client"

import { Button } from "../components/button"
import { Toolbar } from "../components/toolbar"
import { TeamButton, type DraftTeams, type TeamSide } from "./draft-team"
import { Text } from "./text"

export type DraftChoice = "first_pick" | "first_protect_ban"

export type DraftSetupLabels = {
  whoWonRoll: string
  choosePrompt: (team: string) => string
  firstPick: string
  firstBan: string
}

/** Before the first step: who won the roll (one press) and what the winner takes. */
export function DraftSetup({
  teams,
  labels,
  rollWinner,
  choice,
  choosing,
  busy,
  onRollWinner,
  onChoice,
}: {
  teams: DraftTeams
  labels: DraftSetupLabels
  rollWinner?: TeamSide
  /** Stored choice; only the two offered here show as pressed. */
  choice?: string
  /** The winner of the roll still has, or may change, a choice. */
  choosing: boolean
  busy?: boolean
  onRollWinner: (side: TeamSide) => void
  onChoice: (choice: DraftChoice) => void
}) {
  if (!rollWinner) {
    return (
      <div className="draft-setup">
        <Text>{labels.whoWonRoll}</Text>
        <Toolbar>
          {(["red", "blue"] as const).map((side) => (
            <TeamButton key={side} side={side} team={teams[side]} disabled={busy} onClick={() => onRollWinner(side)} />
          ))}
        </Toolbar>
      </div>
    )
  }
  if (!choosing) return null
  const options = [
    ["first_pick", labels.firstPick],
    ["first_protect_ban", labels.firstBan],
  ] as const
  return (
    <div className={`draft-setup team-side--${rollWinner}`}>
      <Text>{labels.choosePrompt(teams[rollWinner].name)}</Text>
      <Toolbar>
        {options.map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            variant={choice === value ? "secondary" : "outline"}
            aria-pressed={choice === value}
            disabled={busy}
            onClick={() => onChoice(value)}
          >
            {label}
          </Button>
        ))}
      </Toolbar>
    </div>
  )
}
