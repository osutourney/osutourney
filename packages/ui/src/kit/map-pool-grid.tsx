import type { ReactNode } from "react"
import { SlotChip } from "../components/slot-chip"
import { cn } from "../lib/cn"
import { TeamTag, type DraftTeam, type TeamSide } from "./draft-team"
import { Text } from "./text"

export type MapPoolCard = {
  key: string
  slot?: string
  /** Mods the slot forces, as chips. */
  mods?: string[]
  title: string
  difficulty?: string
  cover?: string | null
  /** Who protected, banned or picked it. */
  state?: { kind: "protect" | "ban" | "pick"; label: string; side: TeamSide; team: DraftTeam }
  actions?: ReactNode
}

/** The mappool as cards: cover, slot, state by team and the actions each app offers. */
export function MapPoolGrid({ maps, slotColors }: { maps: MapPoolCard[]; slotColors?: Record<string, string> | null }) {
  return (
    <ul className="map-pool">
      {maps.map((map) => (
        <li
          key={map.key}
          className={cn("map-pool__card", map.state && `is-${map.state.kind} team-side--${map.state.side}`)}
        >
          {map.cover ? <img className="map-pool__cover" src={map.cover} alt="" loading="lazy" /> : null}
          <div className="map-pool__head">
            {map.slot ? <SlotChip slot={map.slot} colors={slotColors} /> : null}
            {map.mods?.map((mod) => <SlotChip key={mod} slot={mod} colors={slotColors} size="xs" />)}
            {map.state ? (
              <span className="map-pool__state">
                <strong>{map.state.label}</strong>
                <TeamTag side={map.state.side} team={map.state.team} />
              </span>
            ) : null}
          </div>
          <div>
            <span className="map-pool__title">{map.title}</span>
            {map.difficulty ? <Text muted>[{map.difficulty}]</Text> : null}
          </div>
          <div className="map-pool__actions">{map.actions}</div>
        </li>
      ))}
    </ul>
  )
}
