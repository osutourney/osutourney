#!/usr/bin/env node
/**
 * Gate: fail if Tailwind-like utility classNames remain in apps/ or packages/ui.
 */
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

const patterns = [
  String.raw`className="[^"]*\bflex-col\b`,
  String.raw`className="[^"]*\bgap-[0-9]`,
  String.raw`className="[^"]*\bpx-[0-9]`,
  String.raw`className="[^"]*\bpy-[0-9]`,
  String.raw`className="[^"]*\btext-sm\b`,
  String.raw`className="[^"]*\btext-xs\b`,
  String.raw`className="[^"]*\bbg-muted\b`,
  String.raw`className="[^"]*\bbg-background\b`,
  String.raw`className="[^"]*\brounded-md\b`,
  String.raw`className="[^"]*\brounded-lg\b`,
  String.raw`className="[^"]*\bsize-[0-9]`,
  String.raw`className="[^"]*\bspace-y-`,
  String.raw`className="[^"]*\bborder-border\b`,
  String.raw`className=\{cn\(\s*"[^"]*\bflex `,
  String.raw`className=\{cn\(\s*"[^"]*\bgap-[0-9]`,
]

const hits = []

const SKIP_DIRS = new Set(["node_modules", ".next", "dist", ".turbo", "target"])

function listSources(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) listSources(full, out)
    else if (/\.tsx?$/.test(entry.name)) out.push(full)
  }
  return out
}

const files = ["apps", "packages/ui"].flatMap((d) => listSources(path.join(root, d)))
const regexes = patterns.map((p) => new RegExp(p))

for (const file of files) {
  const rel = path.relative(root, file).replaceAll("\\", "/")
  readFileSync(file, "utf8")
    .split(/\r?\n/)
    .forEach((line, i) => {
      if (regexes.some((re) => re.test(line))) hits.push(`${rel}:${i + 1}:${line.trim()}`)
    })
}

const unique = [...new Set(hits)].filter(
  (l) => !l.includes("kit-text--") && !l.includes("u-sr-only"),
)

if (unique.length === 0) {
  console.log("grep-no-tailwind: OK (no matches)")
  process.exit(0)
}

console.error("grep-no-tailwind: FAIL — Tailwind-like classNames found:\n")
console.error(unique.slice(0, 80).join("\n"))
if (unique.length > 80) console.error(`… and ${unique.length - 80} more`)
process.exit(1)
