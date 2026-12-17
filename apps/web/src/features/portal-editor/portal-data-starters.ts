import type { PortalBlockDto, PortalDataSourceId } from "@osutourney/contracts"
import { newId } from "./portal-library"

function field(
  path: string,
  variant: "text" | "image" | "avatar" | "chip" | "datetime" | "link" | "score" = "text",
  hrefPath?: string,
): PortalBlockDto {
  return {
    id: newId("block"),
    type: "field",
    style: {},
    props: {
      path,
      variant,
      ...(hrefPath ? { hrefPath } : {}),
    },
  }
}

/** Default item templates for curated data sources. */
export function collectionStarter(
  source: PortalDataSourceId,
  opts?: { live?: boolean },
): PortalBlockDto {
  const id = newId("block")
  const live = opts?.live === true || source === "matches_live"
  const children = starterChildren(source)
  return {
    id,
    type: "collection",
    name: source,
    style: {},
    props: {
      source,
      layout: source === "matches_live" || source === "matches" ? "stack" : "stack",
      limit: source === "matches_live" ? 8 : 12,
      live,
      ...(live ? { filter: { liveOnly: true } } : {}),
    },
    children,
  }
}

function starterChildren(source: PortalDataSourceId): PortalBlockDto[] {
  switch (source) {
    case "matches":
    case "matches_live":
      return [
        {
          id: newId("block"),
          type: "box",
          style: { paddingAll: "8" },
          props: { layout: "row", gap: "12", alignItems: "center", justifyContent: "space-between" },
          children: [
            {
              id: newId("block"),
              type: "box",
              style: {},
              props: { layout: "row", gap: "8", alignItems: "center" },
              children: [
                field("homeLogoUrl", "avatar"),
                field("homeName"),
              ],
            },
            {
              id: newId("block"),
              type: "box",
              style: {},
              props: { layout: "row", gap: "6", alignItems: "center" },
              children: [
                field("homeScore", "score"),
                {
                  id: newId("block"),
                  type: "text",
                  style: {},
                  props: { text: "–" },
                },
                field("awayScore", "score"),
              ],
            },
            {
              id: newId("block"),
              type: "box",
              style: {},
              props: { layout: "row", gap: "8", alignItems: "center" },
              children: [
                field("awayName"),
                field("awayLogoUrl", "avatar"),
              ],
            },
            field("status", "chip"),
          ],
        },
      ]
    case "teams":
      return [
        {
          id: newId("block"),
          type: "box",
          style: { paddingAll: "8" },
          props: { layout: "row", gap: "12", alignItems: "center" },
          children: [
            field("logoUrl", "avatar"),
            field("label", "link", "href"),
          ],
        },
      ]
    case "staff":
    case "referees":
      return [
        {
          id: newId("block"),
          type: "box",
          style: { paddingAll: "8" },
          props: { layout: "row", gap: "12", alignItems: "center" },
          children: [
            field("avatarUrl", "avatar"),
            field("label"),
            field("role", "chip"),
          ],
        },
      ]
    case "rounds":
      return [
        {
          id: newId("block"),
          type: "box",
          style: { paddingAll: "8" },
          props: { layout: "row", gap: "12", alignItems: "center", justifyContent: "space-between" },
          children: [
            field("label"),
            field("startsAt", "datetime"),
            field("status", "chip"),
          ],
        },
      ]
    default:
      return [field("label")]
  }
}

export const DATA_SOURCE_STARTERS: Array<{
  source: PortalDataSourceId
  live?: boolean
}> = [
  { source: "matches_live", live: true },
  { source: "matches" },
  { source: "rounds" },
  { source: "teams" },
  { source: "staff" },
  { source: "referees" },
]
