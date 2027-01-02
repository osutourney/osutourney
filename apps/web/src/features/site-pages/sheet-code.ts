/* Pure text operations of the sheet editor. Indexes are UTF-16, as textareas count them. */

export type TextChange = { from: number; to: number; text: string; selectStart: number; selectEnd: number }

const INDENT = "  "

function utf8Length(code: number): number {
  if (code < 0x80) return 1
  if (code < 0x800) return 2
  return code < 0x10000 ? 3 : 4
}

/** bbxlang gives the spans of its edits in UTF-8 bytes. */
export function byteToIndex(source: string, byte: number): number {
  let bytes = 0
  let index = 0
  for (const char of source) {
    if (bytes >= byte) return index
    const code = char.codePointAt(0)!
    bytes += utf8Length(code)
    index += char.length
  }
  return source.length
}

/** `source` with the edits of a quick fix (byte spans that do not overlap). */
export function applyEdits(source: string, edits: ReadonlyArray<{ span: { start: number; end: number }; text: string }>) {
  return [...edits]
    .sort((a, b) => b.span.start - a.span.start)
    .reduce(
      (text, edit) =>
        text.slice(0, byteToIndex(source, edit.span.start)) + edit.text + text.slice(byteToIndex(source, edit.span.end)),
      source,
    )
}

/** The smallest replacement that turns `before` into `after`, so undo and the caret stay close. */
export function changedRange(before: string, after: string): { from: number; to: number; text: string } {
  const max = Math.min(before.length, after.length)
  let head = 0
  while (head < max && before[head] === after[head]) head += 1
  let tail = 0
  while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1
  return { from: head, to: before.length - tail, text: after.slice(head, after.length - tail) }
}

/** Index of a 1-based line and column, kept inside the text. */
export function indexAt(source: string, line: number, column: number): number {
  let start = 0
  for (let current = 1; current < line; current += 1) {
    const next = source.indexOf("\n", start)
    if (next === -1) break
    start = next + 1
  }
  const end = source.indexOf("\n", start)
  return Math.min(start + Math.max(column - 1, 0), end === -1 ? source.length : end)
}

/** Tab and Shift+Tab: at the caret two spaces, over several lines each of them moves. */
export function indentChange(source: string, start: number, end: number, outdent: boolean): TextChange | null {
  const multiline = source.slice(start, end).includes("\n")
  if (!outdent && !multiline) {
    const caret = start + INDENT.length
    return { from: start, to: end, text: INDENT, selectStart: caret, selectEnd: caret }
  }
  const from = source.lastIndexOf("\n", start - 1) + 1
  // A selection that ends at the start of a line does not take that line.
  const last = end > start && source[end - 1] === "\n" ? end - 1 : end
  const found = source.indexOf("\n", last)
  const to = found === -1 ? source.length : found
  const lines = source.slice(from, to).split("\n")
  const moved = lines.map((line) => {
    if (outdent) return line.replace(/^( {1,2}|\t)/, "")
    return line ? INDENT + line : line
  })
  const text = moved.join("\n")
  if (text === source.slice(from, to)) return null
  if (start === end) {
    const caret = Math.max(from, start + moved[0]!.length - lines[0]!.length)
    return { from, to, text, selectStart: caret, selectEnd: caret }
  }
  return { from, to, text, selectStart: from, selectEnd: from + text.length }
}

/** Enter keeps the indentation of the line. */
export function newlineChange(source: string, start: number, end: number): TextChange {
  const lineStart = source.lastIndexOf("\n", start - 1) + 1
  const indent = /^[ \t]*/.exec(source.slice(lineStart, start))![0]
  const caret = start + indent.length + 1
  return { from: start, to: end, text: `\n${indent}`, selectStart: caret, selectEnd: caret }
}
