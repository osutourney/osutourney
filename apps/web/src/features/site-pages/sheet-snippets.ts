/** What the Insert button of the sheet editor writes: official bbxlang tags only. */

export type SheetSnippet = {
  /** Key of its name in `dashboard:sitePages.insert.items`. */
  key: string
  /** Code around the text: the selection, else an example. */
  before: string
  after: string
  /** On lines of its own. */
  block?: boolean
  /** Takes a URL instead of a text. */
  url?: boolean
  /** Its text is `[*]` items, one for each selected line. */
  items?: boolean
  /** Has no text to write. */
  empty?: boolean
}

export const SHEET_SNIPPETS: ReadonlyArray<{ group: string; items: readonly SheetSnippet[] }> = [
  {
    group: "text",
    items: [
      { key: "bold", before: "[b]", after: "[/b]" },
      { key: "italic", before: "[i]", after: "[/i]" },
      { key: "underline", before: "[u]", after: "[/u]" },
      { key: "color", before: "[color=#ff66aa]", after: "[/color]" },
      { key: "link", before: "[url=https://osu.ppy.sh]", after: "[/url]" },
      { key: "heading", before: "[h2]", after: "[/h2]", block: true },
      { key: "center", before: "[center]", after: "[/center]", block: true },
      { key: "list", before: "[list]\n", after: "\n[/list]", block: true, items: true },
      { key: "quote", before: "[quote]", after: "[/quote]", block: true },
    ],
  },
  {
    group: "blocks",
    items: [
      { key: "alert", before: "[alert type=info]", after: "[/alert]", block: true },
      { key: "card", before: '[card title="…"]\n', after: "\n[/card]", block: true },
      { key: "button", before: "[button href=https://osu.ppy.sh]", after: "[/button]" },
      { key: "spoiler", before: '[details title="…"]\n', after: "\n[/details]", block: true },
      { key: "tabs", before: '[tabs]\n[tab title="1"]', after: '[/tab]\n[tab title="2"][/tab]\n[/tabs]', block: true },
      { key: "columns", before: "[grid cols=2]\n[box]", after: "[/box]\n[box][/box]\n[/grid]", block: true },
      { key: "table", before: "[table]\n[tr][th]", after: "[/th][th][/th][/tr]\n[tr][td][/td][td][/td][/tr]\n[/table]", block: true },
      { key: "divider", before: "[divider]", after: "", block: true, empty: true },
    ],
  },
  {
    group: "media",
    items: [
      { key: "image", before: "[img]", after: "[/img]", url: true },
      { key: "youtube", before: "[youtube]", after: "[/youtube]", block: true, url: true },
      { key: "video", before: "[video]", after: "[/video]", block: true, url: true },
      { key: "audio", before: "[audio]", after: "[/audio]", block: true, url: true },
    ],
  },
]

/**
 * The text to write over `start`–`end` of `code`, and where its text ends up, to select it.
 * The selection stays inside the tag; without one, `example` does.
 */
export function insertSnippet(
  code: string,
  start: number,
  end: number,
  snippet: SheetSnippet,
  example: string,
): { text: string; selectStart: number; selectEnd: number } {
  const picked = snippet.empty ? "" : code.slice(start, end) || (snippet.url ? "https://" : example)
  const content = snippet.items
    ? picked.split("\n").filter((line) => line.trim()).map((line) => `[*] ${line}`).join("\n")
    : picked
  const lead = snippet.block && start > 0 && code[start - 1] !== "\n" ? "\n" : ""
  const tail = snippet.block && end < code.length && code[end] !== "\n" ? "\n" : ""
  // A snippet without text keeps what was selected, before it.
  const kept = snippet.empty ? code.slice(start, end) : ""
  const gap = kept && !kept.endsWith("\n") ? "\n" : ""
  const before = `${kept ? kept + gap : lead}${snippet.before}`
  const selectStart = start + before.length + (snippet.items ? "[*] ".length : 0)
  return {
    text: `${before}${content}${snippet.after}${tail}`,
    selectStart,
    selectEnd: start + before.length + content.length,
  }
}
