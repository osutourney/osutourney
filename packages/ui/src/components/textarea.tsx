"use client"

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ChangeEvent,
  type ComponentProps,
} from "react"
import { cn } from "../lib/cn"

export type TextareaProps = ComponentProps<"textarea"> & {
  /** Minimum visible rows (default 2). `rows` is treated as an alias. */
  minRows?: number
  /** Optional cap on auto-grown rows. */
  maxRows?: number
}

function syncHeight(el: HTMLTextAreaElement, minRows: number, maxRows?: number) {
  const styles = window.getComputedStyle(el)
  const lineHeight = Number.parseFloat(styles.lineHeight) || 20
  const paddingY =
    Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom)
  const borderY =
    Number.parseFloat(styles.borderTopWidth) + Number.parseFloat(styles.borderBottomWidth)
  const minHeight = minRows * lineHeight + paddingY + borderY
  const maxHeight = maxRows
    ? maxRows * lineHeight + paddingY + borderY
    : undefined

  el.style.height = "0px"
  const next = Math.max(el.scrollHeight, minHeight)
  el.style.height = `${maxHeight !== undefined ? Math.min(next, maxHeight) : next}px`
  el.style.overflowY = maxHeight !== undefined && next > maxHeight ? "auto" : "hidden"
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, minRows, maxRows, rows, onChange, value, style, ...props },
  forwardedRef,
) {
  const resolvedMinRows = minRows ?? rows ?? 2
  const ref = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(forwardedRef, () => ref.current as HTMLTextAreaElement)

  const resize = useCallback(() => {
    const el = ref.current
    if (!el) return
    syncHeight(el, resolvedMinRows, maxRows)
  }, [maxRows, resolvedMinRows])

  useLayoutEffect(() => {
    resize()
  }, [resize, value])

  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => resize())
    observer.observe(el)
    return () => observer.disconnect()
  }, [resize])

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    onChange?.(event)
    requestAnimationFrame(resize)
  }

  return (
    <textarea
      {...props}
      ref={ref}
      data-slot="textarea"
      rows={resolvedMinRows}
      value={value}
      onChange={handleChange}
      style={style}
      className={cn("input input--textarea", className)}
    />
  )
})
