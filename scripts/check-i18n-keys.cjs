/** Scan app source for t("namespace:key") calls and verify locale JSON files. */
const fs = require("node:fs")
const path = require("node:path")

const root = path.resolve(__dirname, "..")
const scanDirs = [
  path.join(root, "apps/web/src"),
  path.join(root, "packages/portal/src"),
  path.join(root, "packages/features/edition/src"),
]
const localesDir = path.join(root, "packages/i18n/src/locales")

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (/\.(tsx?|jsx?)$/.test(entry.name)) out.push(full)
  }
  return out
}

const used = new Map()
for (const srcDir of scanDirs) {
  for (const file of walk(srcDir)) {
    const source = fs.readFileSync(file, "utf8")
    for (const match of source.matchAll(/\bt\(\s*["'`]([a-zA-Z0-9_.-]+):([a-zA-Z0-9_.-]+)/g)) {
      const key = `${match[1]}:${match[2]}`
      used.set(key, (used.get(key) ?? 0) + 1)
    }
    // Also catch hardcoded i18nKey / titleKey / emptyKey string literals used by portal seeds.
    for (const match of source.matchAll(/["'`]((?:dashboard|site|common|auth):[a-zA-Z0-9_.-]+)["'`]/g)) {
      const key = match[1]
      used.set(key, (used.get(key) ?? 0) + 1)
    }
  }
}

const locales = fs.readdirSync(localesDir)
const fix = process.argv.includes("--fix")
const missing = []

function readValue(object, dotted) {
  let value = object
  for (const part of dotted.split(".")) {
    value = value?.[part]
    if (value === undefined) return undefined
  }
  return value
}

function writeValue(object, dotted, value) {
  const parts = dotted.split(".")
  let cursor = object
  for (const part of parts.slice(0, -1)) {
    if (!cursor[part] || typeof cursor[part] !== "object") cursor[part] = {}
    cursor = cursor[part]
  }
  cursor[parts[parts.length - 1]] = value
}

/** Part of `dashboard` lives in `dashboard-shared.json` (what public pages load). */
function messagesFile(locale, namespace, dotted) {
  if (namespace === "dashboard") {
    const shared = path.join(localesDir, locale, "dashboard-shared.json")
    if (readValue(JSON.parse(fs.readFileSync(shared, "utf8")), dotted) !== undefined) return shared
  }
  return path.join(localesDir, locale, `${namespace}.json`)
}

const enCache = new Map()
function englishValue(namespace, dotted) {
  const cacheKey = `${namespace}:${dotted}`
  if (enCache.has(cacheKey)) return enCache.get(cacheKey)
  const file = messagesFile("en", namespace, dotted)
  const value = fs.existsSync(file)
    ? readValue(JSON.parse(fs.readFileSync(file, "utf8")), dotted)
    : undefined
  enCache.set(cacheKey, value)
  return value
}

for (const locale of locales) {
  const edited = new Map()
  for (const key of used.keys()) {
    // Dynamic template prefixes are not real translation keys.
    if (key.endsWith(".") || key === "dashboard:portal.module") continue
    const separator = key.indexOf(":")
    const namespace = key.slice(0, separator)
    const dotted = key.slice(separator + 1)
    const file = messagesFile(locale, namespace, dotted)
    if (!fs.existsSync(file)) {
      missing.push(`${locale} ${key} (missing namespace file)`)
      continue
    }
    const data = edited.get(file) ?? JSON.parse(fs.readFileSync(file, "utf8"))
    edited.set(file, data)
    if (readValue(data, dotted) === undefined) {
      if (fix) {
        const fallback = englishValue(namespace, dotted)
        if (fallback !== undefined) writeValue(data, dotted, fallback)
      }
      if (!fix || englishValue(namespace, dotted) === undefined) {
        missing.push(`${locale} ${key}`)
      }
    }
  }
  if (fix) {
    for (const [file, data] of edited) {
      fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
    }
  }
}

console.log(`Checked ${used.size} keys across ${locales.length} locales`)
if (missing.length) {
  console.error(`Missing ${missing.length} translations${fix ? " (no English fallback)" : ""}:`)
  console.error(missing.join("\n"))
  process.exitCode = 1
}
