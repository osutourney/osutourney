"use client"

import { useEffect, useState, type RefObject } from "react"

const GAP = 24
const MINIMUM = 480

/** Height that takes an element from where it starts to the foot of the screen. */
export function useFillHeight(ref: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState<number | null>(null)
  useEffect(() => {
    const measure = () => {
      const element = ref.current
      if (!element) return
      const top = element.getBoundingClientRect().top + window.scrollY
      setHeight(Math.max(MINIMUM, Math.floor(window.innerHeight - top - GAP)))
    }
    measure()
    // What is above can change height (a hint, a banner).
    const observer = new ResizeObserver(measure)
    observer.observe(document.body)
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [ref])
  return height
}
