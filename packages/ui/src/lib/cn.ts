type ClassDict = Record<string, unknown>
export type ClassValue =
  | string
  | false
  | null
  | undefined
  | 0
  | ClassDict
  | ClassValue[]

function flatten(input: ClassValue, out: string[]) {
  if (!input) return
  if (typeof input === "string") {
    const trimmed = input.trim()
    if (trimmed) out.push(trimmed)
    return
  }
  if (Array.isArray(input)) {
    for (const item of input) flatten(item, out)
    return
  }
  if (typeof input === "object") {
    for (const [key, on] of Object.entries(input)) {
      if (on) out.push(key)
    }
  }
}

/** Concatenate conditional BEM class strings (no Tailwind merge). */
export function cn(...inputs: ClassValue[]) {
  const out: string[] = []
  for (const input of inputs) flatten(input, out)
  return out.join(" ")
}
