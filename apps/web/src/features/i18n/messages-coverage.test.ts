import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { resources } from "@osutourney/i18n"

/**
 * Staff messages (`dashboard:*`) reach the browser only where `@osutourney/i18n/dashboard` is
 * imported. A page that uses one without it would show the raw key: this walks the imports of
 * every route to prove that none does.
 */
const SRC = path.resolve(__dirname, "../..")
const REGISTRATION = "@osutourney/i18n/dashboard"
const shared = resources.en.dashboard

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
  )

function resolveImport(from: string, spec: string): string | null {
  const relative = spec.startsWith(".") ? path.join(path.dirname(from), spec) : null
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : relative
  if (!base) return null
  const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((suffix) => base + suffix)
    .find((file) => existsSync(file) && statSync(file).isFile())
  return found && /\.tsx?$/.test(found) ? found : null
}

const parsed = new Map<string, { deps: string[]; client: boolean; registers: boolean; keys: string[] }>()
function parse(file: string) {
  const known = parsed.get(file)
  if (known) return known
  const text = readFileSync(file, "utf8")
  const specs = [...text.matchAll(/(?:from\s+|import\s+|import\()\s*["']([^"']+)["']/g)].map((m) => m[1]!)
  const info = {
    deps: specs.flatMap((spec) => resolveImport(file, spec) ?? []),
    client: /^\s*["']use client["']/.test(text),
    registers: specs.includes(REGISTRATION),
    keys: [...text.matchAll(/["'`]dashboard:([A-Za-z0-9_.]+)/g)].map((m) => m[1]!),
  }
  parsed.set(file, info)
  return info
}

/** Server and browser are separate module graphs, so each needs its own registration. */
const reached = new Map<string, Record<"server" | "client", string[]>>()
function reach(entry: string) {
  const known = reached.get(entry)
  if (known) return known
  const seen = { server: new Set<string>(), client: new Set<string>() }
  const visit = (file: string, inClient: boolean) => {
    const info = parse(file)
    const client = inClient || info.client
    const side = client ? seen.client : seen.server
    if (side.has(file)) return
    side.add(file)
    for (const dep of info.deps) visit(dep, client)
  }
  visit(entry, false)
  const out = { server: [...seen.server], client: [...seen.client] }
  reached.set(entry, out)
  return out
}

function isShared(key: string): boolean {
  const parts = key.split(".").filter(Boolean)
  let value: unknown = shared
  for (const part of parts) {
    if (typeof value !== "object" || value === null || !(part in value)) return false
    value = (value as Record<string, unknown>)[part]
  }
  return true
}

function layoutsOf(page: string): string[] {
  const out: string[] = []
  for (let dir = path.dirname(page); dir.startsWith(path.join(SRC, "app")); dir = path.dirname(dir)) {
    const layout = path.join(dir, "layout.tsx")
    if (existsSync(layout)) out.push(layout)
  }
  return out
}

describe("dashboard messages", () => {
  const routes = files(path.join(SRC, "app")).filter((file) =>
    /[\\/](page|layout|error|not-found|loading)\.tsx$/.test(file),
  )

  // Reads hundreds of files: quick alone, slow while the whole workspace builds.
  it("are loaded by every route that uses them", { timeout: 60_000 }, () => {
    const missing: string[] = []
    for (const route of routes) {
      for (const side of ["server", "client"] as const) {
        const own = reach(route)[side]
        const scope = [...own, ...layoutsOf(route).flatMap((layout) => reach(layout)[side])]
        if (scope.some((file) => parse(file).registers)) continue
        const keys = own.flatMap((file) => parse(file).keys).filter((key) => !isShared(key))
        if (keys.length > 0) missing.push(`${path.relative(SRC, route)} (${side}): ${[...new Set(keys)].join(", ")}`)
      }
    }
    expect(missing).toEqual([])
  })
})
