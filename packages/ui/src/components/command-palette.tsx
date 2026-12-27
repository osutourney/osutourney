"use client"

import { IconSearch } from "@tabler/icons-react"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { cn } from "../lib/cn"
import { Dialog, DialogContent, DialogTitle } from "./dialog"

export type CommandItem = {
  id: string
  label: string
  /** Section title; items sharing one are listed together. */
  group?: string
  icon?: ReactNode
  /** Extra words that also match (aliases). */
  keywords?: string
  onSelect: () => void
}

export type CommandPaletteProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: CommandItem[]
  title: string
  placeholder: string
  emptyLabel: string
}

const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")

/** Opens the palette with Ctrl/Cmd+K from anywhere (unless the key is already taken). */
export function useCommandPaletteShortcut(onToggle: () => void) {
  const ref = useRef(onToggle)
  ref.current = onToggle
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return
      if (event.defaultPrevented) return
      event.preventDefault()
      ref.current()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
}

/**
 * Jump-to palette: type to filter, arrows to move, Enter to run, Esc to close.
 * Presentation only — callers decide what the items do.
 */
export function CommandPalette({
  open,
  onOpenChange,
  items,
  title,
  placeholder,
  emptyLabel,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const visible = useMemo(() => {
    const needle = fold(query.trim())
    if (!needle) return items
    return items.filter((item) =>
      fold(`${item.label} ${item.keywords ?? ""} ${item.group ?? ""}`).includes(needle),
    )
  }, [items, query])

  useEffect(() => {
    if (open) return
    setQuery("")
    setActive(0)
  }, [open])

  useEffect(() => {
    setActive(0)
  }, [query])

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [active])

  function run(item: CommandItem | undefined) {
    if (!item) return
    onOpenChange(false)
    item.onSelect()
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActive((i) => (visible.length ? (i + 1) % visible.length : 0))
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActive((i) => (visible.length ? (i - 1 + visible.length) % visible.length : 0))
    } else if (event.key === "Enter") {
      event.preventDefault()
      run(visible[active])
    }
  }

  let lastGroup: string | undefined

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="command-palette" onKeyDown={onKeyDown}>
        <DialogTitle className="u-sr-only">{title}</DialogTitle>
        <label className="command-palette__search">
          <IconSearch size={18} aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            role="combobox"
            aria-expanded
            aria-controls="command-palette-list"
            aria-activedescendant={visible[active] ? `command-${visible[active]!.id}` : undefined}
            className="command-palette__input"
          />
          <kbd className="command-palette__kbd">Esc</kbd>
        </label>
        {visible.length === 0 ? (
          <p className="command-palette__empty">{emptyLabel}</p>
        ) : (
          <ul id="command-palette-list" ref={listRef} role="listbox" className="command-palette__list">
            {visible.map((item, index) => {
              const showGroup = item.group && item.group !== lastGroup
              lastGroup = item.group
              return (
                <li key={item.id} role="presentation">
                  {showGroup ? <p className="command-palette__group">{item.group}</p> : null}
                  <button
                    type="button"
                    role="option"
                    id={`command-${item.id}`}
                    data-index={index}
                    aria-selected={index === active}
                    className={cn("command-palette__item", index === active && "is-active")}
                    onMouseMove={() => setActive(index)}
                    onClick={() => run(item)}
                  >
                    {item.icon ? (
                      <span className="command-palette__icon" aria-hidden>
                        {item.icon}
                      </span>
                    ) : null}
                    <span>{item.label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
