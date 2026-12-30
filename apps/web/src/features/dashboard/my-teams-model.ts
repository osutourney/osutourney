

export const FILTER_KEYS = ["q", "tournament", "edition", "gamemode", "kind"] as const

/** Independent sheets come whole (the API's largest page) and follow the teams in one list. */
export const WORKSPACES_LIMIT = 100

export const GAMEMODE_LABELS: Record<string, string> = {
  osu: "osu!",
  taiko: "osu!taiko",
  fruits: "osu!catch",
  mania: "osu!mania",
}
