#!/usr/bin/env node
/**
 * Gate: fail if Tailwind-like utility classNames remain in apps/ or packages/ui.
 */
import { spawnSync } from "node:child_process"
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

for (const pattern of patterns) {
  const result = spawnSync(
    "rg",
    [
      "-n",
      "--glob",
      "*.tsx",
      "--glob",
      "*.ts",
      "-e",
      pattern,
      "apps",
      "packages/ui",
    ],
    { cwd: root, encoding: "utf8" },
  )

  if (result.error) {
    console.error("grep-no-tailwind: rg not available:", result.error.message)
    process.exit(2)
  }

  if (result.status === 0 && result.stdout) {
    hits.push(
      ...result.stdout
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    )
  } else if (result.status !== 0 && result.status !== 1) {
    console.error(result.stderr || `rg exited ${result.status}`)
    process.exit(2)
  }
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
