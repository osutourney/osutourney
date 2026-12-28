

export type HubDialog =
  | "rename"
  | "team"
  | "member"
  | "mappool"
  | "beatmap"
  | "match"
  | null

export type PendingRemove =
  | { kind: "beatmap"; poolId: string; beatmapId: string }
  | { kind: "mappool"; poolId: string }
  | { kind: "team"; teamId: string }
  | { kind: "player"; playerId: string }
