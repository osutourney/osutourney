import { applyFeedbackPreferences, readFeedbackPreferences } from "./preferences"
import { playSound } from "./sound"

const PRESSABLE = ".btn, [data-ripple]"
const GAP = 6

function ripple(target: HTMLElement, event: PointerEvent) {
  if (document.documentElement.dataset.motion === "minimal") return
  const box = target.getBoundingClientRect()
  target.style.setProperty("--ripple-x", `${event.clientX - box.left}px`)
  target.style.setProperty("--ripple-y", `${event.clientY - box.top}px`)
  target.removeAttribute("data-rippling")
  void target.offsetWidth
  target.setAttribute("data-rippling", "")
}

/**
 * Where the tooltip goes. Never inside a dialog popup: its transform would offset our fixed position and widen
 * its scroll area. The portal around it is still painted above the modal (`--z-tooltip`). A native modal
 * `<dialog>` is in the top layer, so there it has to be inside.
 */
export function hintHost(target: Pick<Element, "closest">, fallback: Element): Element {
  return target.closest("dialog") ?? target.closest("[data-base-ui-portal]") ?? fallback
}

/**
 * Shows the `title` of an element as our own tooltip: the browser's cannot be styled. The attribute
 * is taken away the first time it is pointed at, and its text stays readable to screen readers.
 */
function tooltips() {
  const tip = document.createElement("div")
  tip.className = "hint"
  tip.setAttribute("role", "tooltip")
  let shownFor: HTMLElement | null = null

  const hide = () => {
    shownFor = null
    tip.remove()
  }

  const show = (from: EventTarget | null) => {
    const target = (from as Element | null)?.closest?.<HTMLElement>("[title], [data-hint]") ?? null
    if (target === shownFor) return
    hide()
    if (!target) return
    const title = target.getAttribute("title")
    if (title !== null) {
      target.dataset.hint = title
      target.removeAttribute("title")
      target.setAttribute(target.getAttribute("aria-label") || target.textContent?.trim() ? "aria-description" : "aria-label", title)
    }
    const text = target.dataset.hint
    if (!text) return
    shownFor = target
    tip.textContent = text
    hintHost(target, document.body).append(tip)
    const box = target.getBoundingClientRect()
    const own = tip.getBoundingClientRect()
    const left = Math.min(Math.max(box.left + box.width / 2 - own.width / 2, GAP), window.innerWidth - own.width - GAP)
    const above = box.top - own.height - GAP
    tip.style.translate = `${left}px ${above >= GAP ? above : box.bottom + GAP}px`
  }

  const over = (event: Event) => show(event.target)
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") hide()
  }
  document.addEventListener("pointerover", over)
  document.addEventListener("focusin", over)
  document.addEventListener("focusout", hide)
  document.addEventListener("pointerdown", hide)
  document.addEventListener("keydown", key)
  window.addEventListener("scroll", hide, true)
  return () => {
    hide()
    document.removeEventListener("pointerover", over)
    document.removeEventListener("focusin", over)
    document.removeEventListener("focusout", hide)
    document.removeEventListener("pointerdown", hide)
    document.removeEventListener("keydown", key)
    window.removeEventListener("scroll", hide, true)
  }
}

/** One set of listeners for the page: ripple, press sounds and tooltips. Returns what undoes it. */
export function enableFeedback() {
  applyFeedbackPreferences(readFeedbackPreferences())

  const press = (event: PointerEvent) => {
    const target = (event.target as Element).closest?.<HTMLElement>(PRESSABLE)
    if (target && !target.matches(":disabled")) ripple(target, event)
  }
  const click = (event: Event) => {
    const element = event.target as Element
    if (element.closest?.("[role=tab]")) return playSound("tab")
    const toggle = element.closest?.("[role=switch], [role=checkbox]")
    // The state has not changed yet while the click is being handled.
    if (toggle) return playSound(toggle.getAttribute("aria-checked") === "true" ? "toggle-off" : "toggle-on")
    if (element.closest?.("[role=radio], [role=option]")) return playSound("select")
    if (element.closest?.(PRESSABLE)) playSound("click")
  }

  document.addEventListener("pointerdown", press)
  document.addEventListener("click", click, true)
  const stopTooltips = tooltips()
  return () => {
    document.removeEventListener("pointerdown", press)
    document.removeEventListener("click", click, true)
    stopTooltips()
  }
}
