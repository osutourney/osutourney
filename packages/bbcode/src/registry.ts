import type { TagDefinition } from "./types.js"

const NAME_RE = /^[a-z0-9*]+$/

/** Identity helper that validates a tag definition. */
export function defineTag(def: TagDefinition): TagDefinition {
  if (!NAME_RE.test(def.name)) throw new Error(`Invalid BBCode tag name: ${def.name}`)
  return def
}

export type TagRegistry = {
  get(name: string): TagDefinition | undefined
  has(name: string): boolean
  names(): string[]
  /** Returns a new registry with extra tags (later definitions win). */
  extend(...defs: TagDefinition[]): TagRegistry
}

export function createRegistry(defs: readonly TagDefinition[] = []): TagRegistry {
  const map = new Map<string, TagDefinition>()
  for (const def of defs) map.set(defineTag(def).name, def)
  return {
    get: (name) => map.get(name),
    has: (name) => map.has(name),
    names: () => [...map.keys()],
    extend: (...more) => createRegistry([...map.values(), ...more]),
  }
}
