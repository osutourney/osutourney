import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const locales = ["en", "es"]
const namespaces = ["common", "auth", "site", "dashboard", "dashboard-shared"]

function keys(o, prefix = "") {
  const out = []
  for (const [k, v] of Object.entries(o)) {
    const p = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === "object" && !Array.isArray(v)) out.push(...keys(v, p))
    else out.push(p)
  }
  return out
}

let failed = false

for (const ns of namespaces) {
  const enPath = path.join(ROOT, "src/locales/en", `${ns}.json`)
  const en = JSON.parse(fs.readFileSync(enPath, "utf8"))
  const enKeys = keys(en).sort()

  for (const loc of locales) {
    const p = path.join(ROOT, "src/locales", loc, `${ns}.json`)
    if (!fs.existsSync(p)) {
      console.error(`missing file: ${loc}/${ns}.json`)
      failed = true
      continue
    }
    const data = JSON.parse(fs.readFileSync(p, "utf8"))
    const locKeys = keys(data).sort()
    const missing = enKeys.filter((k) => !locKeys.includes(k))
    const extra = locKeys.filter((k) => !enKeys.includes(k))
    if (missing.length || extra.length) {
      failed = true
      console.error(`${ns} shape mismatch: ${loc}`)
      if (missing.length) console.error(`  missing (${missing.length}):`, missing.slice(0, 20).join(", "))
      if (extra.length) console.error(`  extra (${extra.length}):`, extra.slice(0, 20).join(", "))
    }
  }
}

if (failed) {
  process.exitCode = 1
  throw new Error("i18n locale parity failed (en/es must stay complete for all namespaces)")
}

console.log(`i18n OK: ${namespaces.join(", ")} complete for ${locales.join(", ")}`)
