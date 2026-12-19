const MAX_URL_LENGTH = 2048
// eslint-disable-next-line no-control-regex
const CONTROL_OR_SPACE = /[\u0000-\u0020\u007f-\u009f\u2028\u2029]/

/** Returns a normalized http(s) URL, or null. Everything else (javascript:, data:, relative…) is rejected. */
export function sanitizeUrl(input: string | undefined): string | null {
  if (!input) return null
  const value = input.trim()
  if (!value || value.length > MAX_URL_LENGTH || CONTROL_OR_SPACE.test(value)) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  if (!url.hostname || url.username || url.password) return null
  return url.href
}

const NAMED_COLORS = new Set(
  (
    "black white red green blue yellow orange purple pink brown gray grey silver gold cyan magenta lime " +
    "navy teal maroon olive aqua fuchsia indigo violet crimson coral salmon turquoise lightblue lightgreen " +
    "darkblue darkgreen darkred darkgray darkgrey lightgray lightgrey skyblue tomato orchid plum tan"
  ).split(" "),
)
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

export function sanitizeColor(input: string | undefined): string | null {
  if (!input) return null
  const value = input.trim().toLowerCase()
  if (HEX_COLOR.test(value)) return value
  if (NAMED_COLORS.has(value)) return value
  return null
}

/** `[size=N]` → CSS percentage string (50–200), or null. */
export function sanitizeSize(input: string | undefined): string | null {
  if (!input) return null
  const match = /^(\d{1,3})%?$/.exec(input.trim())
  if (!match) return null
  const n = Number(match[1])
  if (n < 50 || n > 200) return null
  return `${n}%`
}
