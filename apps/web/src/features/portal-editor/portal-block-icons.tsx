import type { PortalBlockDto } from "@osutourney/contracts"
import {
  IconBox,
  IconClick,
  IconH1,
  IconLayoutNavbar,
  IconMinus,
  IconPhoto,
  IconPuzzle,
  IconSpacingVertical,
  IconTable,
  IconTextCaption,
  IconUsers,
  IconVideo,
} from "@tabler/icons-react"
import type { ReactNode } from "react"

/** Compact icon for a portal block type (library, layers, chrome). */
export function portalBlockIcon(type: PortalBlockDto["type"], size = 16): ReactNode {
  const props = { size, "aria-hidden": true as const }
  switch (type) {
    case "hero":
      return <IconLayoutNavbar {...props} />
    case "heading":
      return <IconH1 {...props} />
    case "text":
      return <IconTextCaption {...props} />
    case "image":
      return <IconPhoto {...props} />
    case "video":
      return <IconVideo {...props} />
    case "button":
      return <IconClick {...props} />
    case "box":
      return <IconBox {...props} />
    case "spacer":
      return <IconSpacingVertical {...props} />
    case "divider":
      return <IconMinus {...props} />
    case "instance":
      return <IconPuzzle {...props} />
    case "embed_roster":
    case "module_teams":
    case "module_players":
    case "module_staff":
    case "module_free_agents":
      return <IconUsers {...props} />
    case "embed_standings":
    case "module_standings":
    case "module_groups":
    case "module_brackets":
    case "module_stats":
    case "module_mvp":
      return <IconTable {...props} />
    default:
      return <IconPuzzle {...props} />
  }
}
