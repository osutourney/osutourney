import {
  createEmptyBundle,
  localEditionBundleSchema,
  localStoreDocumentSchema,
  nowIso,
  type LocalEditionBundle,
  type LocalStoreDocument,
} from "./schema"

export const LOCAL_STORE_KEY = "osutourney.referee.local.v1"
/** Copy of a store this version could not read, so the next save does not lose it. */
export const LOCAL_STORE_BACKUP_KEY = `${LOCAL_STORE_KEY}.unreadable`

type StoreListener = () => void

const listeners = new Set<StoreListener>()

function emptyDoc(): LocalStoreDocument {
  return { version: 1, editions: {} }
}

/**
 * Keeps the editions that are fine when one is not, and sets the original text aside.
 */
function recoverDoc(raw: string, parsed: unknown): LocalStoreDocument {
  localStorage.setItem(LOCAL_STORE_BACKUP_KEY, raw)
  const doc = emptyDoc()
  const editions = parsed && typeof parsed === "object" ? (parsed as { editions?: unknown }).editions : null
  if (!editions || typeof editions !== "object") return doc
  for (const [id, value] of Object.entries(editions)) {
    const bundle = localEditionBundleSchema.safeParse(value)
    if (bundle.success) doc.editions[id] = bundle.data
  }
  return doc
}

function readRaw(): LocalStoreDocument {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(LOCAL_STORE_KEY)
    if (!raw) return emptyDoc()
    const parsed = JSON.parse(raw) as unknown
    const result = localStoreDocumentSchema.safeParse(parsed)
    if (!result.success) {
      console.warn("Referee local store parse failed; keeping the readable editions", result.error.flatten())
      return recoverDoc(raw, parsed)
    }
    return result.data
  } catch (error) {
    console.warn("Referee local store read failed:", error)
    return raw ? recoverDoc(raw, null) : emptyDoc()
  }
}

function writeRaw(doc: LocalStoreDocument) {
  localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(doc))
  for (const listener of listeners) listener()
}

/** Subscribe to store mutations (React Query invalidation / UI refresh). */
export function subscribeLocalStore(listener: StoreListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function listLocalBundles(): LocalEditionBundle[] {
  const doc = readRaw()
  return Object.values(doc.editions).sort(
    (a, b) => b.edition.updatedAt.localeCompare(a.edition.updatedAt),
  )
}

export function getLocalBundle(editionId: string): LocalEditionBundle | null {
  return readRaw().editions[editionId] ?? null
}

export function upsertLocalBundle(bundle: LocalEditionBundle): LocalEditionBundle {
  const result = localEditionBundleSchema.safeParse(bundle)
  if (!result.success) {
    console.error("Referee local bundle validation failed:", result.error.flatten())
    throw new Error("Local tournament data is invalid and could not be saved")
  }
  const parsed = result.data
  const now = nowIso()
  const next: LocalEditionBundle = {
    ...parsed,
    tournament: { ...parsed.tournament, updatedAt: now },
    edition: { ...parsed.edition, updatedAt: now },
  }
  const doc = readRaw()
  doc.editions[next.edition.id] = next
  writeRaw(doc)
  return next
}

export function removeLocalBundle(editionId: string): boolean {
  const doc = readRaw()
  if (!doc.editions[editionId]) return false
  delete doc.editions[editionId]
  writeRaw(doc)
  return true
}

export function createLocalEdition(input: {
  tournamentName: string
  editionName: string
  abbreviation?: string
}): LocalEditionBundle {
  return upsertLocalBundle(createEmptyBundle(input))
}

/** Validate a JSON document without writing it to the store. */
export function parseLocalBundleJson(raw: unknown): LocalEditionBundle {
  return localEditionBundleSchema.parse(raw)
}

/**
 * Import a JSON document. If the edition UUID already exists, replace the bundle;
 * otherwise insert. Returns the stored bundle.
 */
export function importLocalBundleJson(raw: unknown): LocalEditionBundle {
  return upsertLocalBundle(parseLocalBundleJson(raw))
}

export function exportLocalBundleJson(editionId: string): string {
  const bundle = getLocalBundle(editionId)
  if (!bundle) throw new Error("Local edition not found")
  return JSON.stringify(bundle, null, 2)
}

/** Mutate one edition bundle atomically. */
export function updateLocalBundle(
  editionId: string,
  mutate: (bundle: LocalEditionBundle) => LocalEditionBundle,
): LocalEditionBundle {
  const current = getLocalBundle(editionId)
  if (!current) throw new Error("Local edition not found")
  return upsertLocalBundle(mutate(structuredClone(current)))
}

