"use client"

import { IconArrowsMove } from "@tabler/icons-react"
import { useRef, type KeyboardEvent, type PointerEvent } from "react"
import { Button } from "../components/button"
import { useUiLabels } from "../lib/ui-labels"

const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const between = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))

/**
 * Moving and resizing a dialog, by pointer or keyboard, after miliastry-ui. It stays on screen and
 * small screens turn it off (the handles are hidden there).
 */
export function WindowHandles() {
  const labels = useUiLabels()
  const offset = useRef({ x: 0, y: 0 })
  const size = useRef<{ width: number; height: number } | null>(null)

  const windowOf = (element: Element) => element.closest<HTMLElement>("[data-slot=dialog-content]")

  const moveTo = (popup: HTMLElement, x: number, y: number) => {
    const rect = popup.getBoundingClientRect()
    const left = rect.left - offset.current.x
    const top = rect.top - offset.current.y
    offset.current = {
      x: between(x, -left, window.innerWidth - rect.width - left),
      y: between(y, -top, window.innerHeight - rect.height - top),
    }
    popup.style.translate = `${offset.current.x}px ${offset.current.y}px`
  }

  const resizeTo = (popup: HTMLElement, width: number, height: number) => {
    const next = { width: between(width, 240, window.innerWidth), height: between(height, 160, window.innerHeight) }
    size.current = next
    popup.style.width = `${next.width}px`
    popup.style.maxWidth = "none"
    popup.style.height = `${next.height}px`
    popup.style.maxHeight = "none"
  }

  const drag = (start: PointerEvent<HTMLElement>, change: (popup: HTMLElement) => (dx: number, dy: number) => void) => {
    const popup = windowOf(start.currentTarget)
    if (!popup || start.button !== 0) return
    start.preventDefault()
    const handle = start.currentTarget
    const apply = change(popup)
    handle.setPointerCapture(start.pointerId)
    const follow = (event: globalThis.PointerEvent) => apply(event.clientX - start.clientX, event.clientY - start.clientY)
    const end = () => {
      handle.removeEventListener("pointermove", follow)
      handle.removeEventListener("pointerup", end)
      handle.removeEventListener("pointercancel", end)
    }
    handle.addEventListener("pointermove", follow)
    handle.addEventListener("pointerup", end)
    handle.addEventListener("pointercancel", end)
  }

  const keys = (event: KeyboardEvent<HTMLElement>, resize: boolean) => {
    const popup = windowOf(event.currentTarget)
    const step = STEPS[event.key]
    if (!popup || !step) return
    event.preventDefault()
    const far = event.shiftKey ? 64 : 16
    if (!resize) return moveTo(popup, offset.current.x + step[0] * far, offset.current.y + step[1] * far)
    const rect = popup.getBoundingClientRect()
    resizeTo(popup, rect.width + step[0] * far, rect.height + step[1] * far)
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="dialog__move"
        aria-label={labels.move}
        onKeyDown={(event) => keys(event, false)}
        onPointerDown={(event) =>
          drag(event, (popup) => {
            const from = { ...offset.current }
            return (dx, dy) => moveTo(popup, from.x + dx, from.y + dy)
          })
        }
      >
        <IconArrowsMove className="icon" aria-hidden />
      </Button>
      <button
        type="button"
        className="dialog__resize"
        aria-label={labels.resize}
        onKeyDown={(event) => keys(event, true)}
        onPointerDown={(event) =>
          drag(event, (popup) => {
            const from = popup.getBoundingClientRect()
            // It is centred, so it grows to both sides: twice as much keeps the corner under the pointer.
            return (dx, dy) => resizeTo(popup, from.width + dx * 2, from.height + dy * 2)
          })
        }
      />
    </>
  )
}
