import { coreRegistry, parse, renderToReact } from "@osutourney/bbcode"
import { cn } from "@osutourney/ui"
import "./bbcode.css"

/**
 * Renders a BBCode sheet. Server-safe (no hooks): the parser is limit-bound and the renderer
 * only emits React elements, so the same component serves public pages and editor previews.
 */
export function BBCodeView({ source, className }: { source: string; className?: string }) {
  return <div className={cn("bbcode", className)}>{renderToReact(parse(source), coreRegistry)}</div>
}
