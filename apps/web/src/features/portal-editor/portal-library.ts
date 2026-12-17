import type { PortalBlockDto } from "@osutourney/contracts"
import { portalBlockModule } from "@/lib/edition-portal-theme"

export { portalBlockModule as libraryBlockModule }

export const LIBRARY_TYPES = [
  "hero",
  "heading",
  "text",
  "image",
  "video",
  "button",
  "box",
  "collection",
  "field",
  "form",
  "input",
  "action",
  "bracket",
  "spacer",
  "divider",
  "embed_roster",
  "embed_schedule",
  "embed_standings",
  "embed_mappool",
  "module_overview",
  "module_live_matches",
  "module_mvp",
  "module_schedule",
  "module_standings",
  "module_brackets",
  "module_groups",
  "module_teams",
  "module_players",
  "module_staff",
  "module_mappools",
  "module_rounds",
  "module_lobbies",
  "module_stats",
  "module_free_agents",
  "module_register",
  "module_screening",
  "module_my_team",
  "module_team_detail",
  "module_player_detail",
  "module_match_detail",
  "module_mappool_detail",
  "module_edition_grid",
] as const satisfies readonly PortalBlockDto["type"][]

export type LibraryBlockType = (typeof LIBRARY_TYPES)[number]

export const LIBRARY_GROUPS = [
  {
    id: "content",
    types: ["hero", "heading", "text", "button"] as const satisfies readonly LibraryBlockType[],
  },
  {
    id: "media",
    types: ["image", "video"] as const satisfies readonly LibraryBlockType[],
  },
  {
    id: "layout",
    types: ["box", "spacer", "divider"] as const satisfies readonly LibraryBlockType[],
  },
  {
    id: "data",
    types: ["collection", "field"] as const satisfies readonly LibraryBlockType[],
  },
  {
    id: "interactive",
    types: ["form", "input", "action", "bracket"] as const satisfies readonly LibraryBlockType[],
  },
  {
    id: "competition",
    types: [
      "embed_roster",
      "embed_schedule",
      "embed_standings",
      "embed_mappool",
    ] as const satisfies readonly LibraryBlockType[],
  },
  {
    id: "modules",
    types: [
      "module_overview",
      "module_live_matches",
      "module_mvp",
      "module_schedule",
      "module_standings",
      "module_brackets",
      "module_groups",
      "module_teams",
      "module_players",
      "module_staff",
      "module_mappools",
      "module_rounds",
      "module_lobbies",
      "module_stats",
      "module_free_agents",
      "module_register",
      "module_screening",
      "module_my_team",
      "module_team_detail",
      "module_player_detail",
      "module_match_detail",
      "module_mappool_detail",
      "module_edition_grid",
    ] as const satisfies readonly LibraryBlockType[],
  },
] as const

export type LibraryGroupId = (typeof LIBRARY_GROUPS)[number]["id"]

export function libraryGroupForType(type: PortalBlockDto["type"]): LibraryGroupId | null {
  for (const group of LIBRARY_GROUPS) {
    if ((group.types as readonly string[]).includes(type)) return group.id
  }
  return null
}

export { THEME_PRESETS } from "./theme-color-presets"

export function newId(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
}

export function emptyBlock(type: PortalBlockDto["type"]): PortalBlockDto {
  const id = newId("block")
  switch (type) {
    case "hero":
      return {
        id,
        type,
        style: { minHeight: "16rem" },
        props: {
          title: "Hero",
          subtitle: "",
          imageUrl: null,
          ctaLabel: "",
          ctaUrl: null,
          variant: "banner",
          useBrandBanner: true,
        },
      }
    case "heading":
      return { id, type, style: {}, props: { text: "Heading", level: 2 } }
    case "text":
      return { id, type, style: {}, props: { text: "Body text" } }
    case "image":
      return {
        id,
        type,
        style: {},
        props: {
          src: null,
          alt: "",
          objectFit: "cover",
          loading: "lazy",
          decoding: "async",
        },
      }
    case "video":
      return {
        id,
        type,
        style: {},
        props: {
          provider: "youtube",
          src: null,
          poster: null,
          title: "",
          autoplay: false,
          muted: true,
          loop: false,
          controls: true,
          preload: "metadata",
          lazy: true,
          aspectRatio: "16:9",
        },
      }
    case "button":
      return {
        id,
        type,
        style: {},
        props: { label: "Button", url: null, variant: "solid" },
      }
    case "form":
      return {
        id,
        type,
        style: { paddingAll: 16, borderRadius: "1rem", borderWidth: 1 },
        props: { layout: "stack", gap: 12, action: "register_player" },
        children: [],
      }
    case "input":
      return {
        id,
        type,
        style: {},
        props: { name: "field", label: "Field", inputType: "text", required: false },
      }
    case "action":
      return {
        id,
        type,
        style: {},
        props: { label: "Submit", action: "navigate", variant: "solid" },
      }
    case "bracket":
      return { id, type, style: {}, props: {} }
    case "divider":
      return { id, type, style: {}, props: {} }
    case "spacer":
      return { id, type, style: { height: "2rem" }, props: {} }
    case "box":
      return {
        id,
        type,
        style: { minHeight: "3rem", backgroundColor: "transparent" },
        props: { layout: "stack", gap: 12 },
        children: [],
      }
    case "collection":
      return {
        id,
        type,
        style: {},
        props: { source: "matches", layout: "stack", gap: 8, limit: 12, live: false },
        children: [
          {
            id: newId("block"),
            type: "field",
            style: {},
            props: { path: "label", variant: "text" },
          },
        ],
      }
    case "field":
      return {
        id,
        type,
        style: {},
        props: { path: "label", variant: "text" },
      }
    case "instance":
      return {
        id,
        type,
        style: {},
        props: { componentId: "" },
      }
    case "embed_roster":
    case "embed_schedule":
    case "embed_standings":
      return { id, type, style: {}, props: { limit: 20 } }
    case "embed_mappool":
      return { id, type, style: {}, props: { limit: 12 } }
    default:
      if (String(type).startsWith("module_")) {
        return { id, type, style: {}, props: {} }
      }
      throw new Error(`Unknown block type: ${String(type)}`)
  }
}
