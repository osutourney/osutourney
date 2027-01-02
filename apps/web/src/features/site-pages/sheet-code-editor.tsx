"use client"

import type { Diagnostic } from "@bbxlang/html/editor"
import { SITE_PAGE_BBCODE_MAX } from '@osutourney/contracts/site-pages';
import { useImperativeHandle, useMemo, useRef, type KeyboardEvent, type Ref } from "react"
import { indentChange, indexAt, newlineChange, type TextChange } from "./sheet-code"
import type { Bbxlang } from "./use-bbxlang"

export type SheetCodeHandle = {
  selection: () => { start: number; end: number }
  /** Typed by the browser, so Ctrl+Z undoes it. */
  apply: (change: TextChange) => void
  jump: (line: number, column: number) => void
}

const SEVERITY_ORDER = ["error", "warning", "info", "hint"] as const

/** The worst diagnostic of each line. */
function severityByLine(diagnostics: Diagnostic[]) {
  const lines = new Map<number, (typeof SEVERITY_ORDER)[number]>()
  for (const item of diagnostics) {
    if (item.file) continue
    const line = item.range.start.line
    const known = lines.get(line)
    if (known && SEVERITY_ORDER.indexOf(known) <= SEVERITY_ORDER.indexOf(item.severity)) continue
    lines.set(line, item.severity)
  }
  return lines
}

/**
 * A textarea over its highlighted copy, with line numbers. Lines do not wrap, so the three
 * layers stay aligned; the textarea keeps the native caret, selection and undo.
 */
export function SheetCodeEditor({
  ref,
  code,
  onCode,
  bbx,
  diagnostics,
  label,
  describedBy,
}: {
  ref?: Ref<SheetCodeHandle>
  code: string
  onCode: (code: string) => void
  bbx: Bbxlang | null | false
  diagnostics: Diagnostic[]
  label: string
  describedBy?: string
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  /** Escape then Tab leaves the editor: Tab alone indents. */
  const leaving = useRef(false)
  const html = useMemo(() => (bbx ? bbx.highlight(code) : null), [bbx, code])
  const count = useMemo(() => code.split("\n").length, [code])
  const marks = useMemo(() => severityByLine(diagnostics), [diagnostics])

  function apply(change: TextChange) {
    const el = field.current
    if (!el) return
    const next = el.value.slice(0, change.from) + change.text + el.value.slice(change.to)
    if (next.length > SITE_PAGE_BBCODE_MAX) return
    el.focus()
    el.setSelectionRange(change.from, change.to)
    const typed = change.text
      ? document.execCommand("insertText", false, change.text)
      : document.execCommand("delete")
    if (!typed) onCode(next)
    requestAnimationFrame(() => el.setSelectionRange(change.selectStart, change.selectEnd))
  }

  useImperativeHandle(ref, () => ({
    selection: () => ({ start: field.current?.selectionStart ?? 0, end: field.current?.selectionEnd ?? 0 }),
    apply,
    jump: (line, column) => {
      const el = field.current
      const box = scroller.current
      if (!el || !box) return
      const index = indexAt(el.value, line, column)
      el.focus({ preventScroll: true })
      el.setSelectionRange(index, index)
      const height = box.scrollHeight / count
      box.scrollTop = (line - 1) * height - box.clientHeight / 2
      box.scrollLeft = 0
    },
  }))

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape") {
      leaving.current = true
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return
    const { selectionStart: start, selectionEnd: end, value } = event.currentTarget
    if (event.key === "Tab" && !leaving.current) {
      event.preventDefault()
      const change = indentChange(value, start, end, event.shiftKey)
      if (change) apply(change)
      return
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      apply(newlineChange(value, start, end))
      return
    }
    if (event.key !== "Shift") leaving.current = false
  }

  return (
    <div ref={scroller} className="sheet-code" data-highlighted={html !== null}>
      <div className="sheet-code__gutter" aria-hidden>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="sheet-code__number" data-severity={marks.get(i + 1)}>
            {i + 1}
          </div>
        ))}
      </div>
      <div className="sheet-code__body">
        <div className="sheet-code__marks" aria-hidden>
          {[...marks].map(([line, severity]) => (
            <div
              key={line}
              className="sheet-code__mark"
              data-severity={severity}
              style={{ top: `calc(${line - 1} * var(--sheet-line))` }}
            />
          ))}
        </div>
        {/* The trailing space gives an empty last line its height. */}
        <pre
          className="sheet-code__layer"
          aria-hidden
          {...(html === null ? { children: `${code} ` } : { dangerouslySetInnerHTML: { __html: `${html} ` } })}
        />
        <textarea
          ref={field}
          className="sheet-code__input"
          aria-label={label}
          aria-describedby={describedBy}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          wrap="off"
          value={code}
          maxLength={SITE_PAGE_BBCODE_MAX}
          onChange={(event) => onCode(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => (leaving.current = false)}
        />
      </div>
    </div>
  )
}
