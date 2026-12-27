import { open, save } from "@tauri-apps/plugin-dialog"
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs"
import { isTauriRuntime } from "../irc-bridge"

const JSON_FILTER = [{ name: "JSON", extensions: ["json"] }]

type SaveFilePickerWindow = Window & {
  showSaveFilePicker?: (options?: {
    suggestedName?: string
    types?: Array<{ description?: string; accept: Record<string, string[]> }>
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: string) => Promise<void>
      close: () => Promise<void>
    }>
  }>
  showOpenFilePicker?: (options?: {
    multiple?: boolean
    types?: Array<{ description?: string; accept: Record<string, string[]> }>
  }) => Promise<
    Array<{
      getFile: () => Promise<File>
    }>
  >
}

/**
 * Save JSON via native Save As (Tauri) or browser picker / download fallback.
 * Returns false when the user cancels.
 */
export async function saveJsonFile(filename: string, contents: string): Promise<boolean> {
  if (isTauriRuntime()) {
    const path = await save({
      defaultPath: filename,
      filters: JSON_FILTER,
    })
    if (!path) return false
    await writeTextFile(path, contents)
    return true
  }

  const win = window as SaveFilePickerWindow
  if (typeof win.showSaveFilePicker === "function") {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: "JSON",
            accept: { "application/json": [".json"] },
          },
        ],
      })
      const writable = await handle.createWritable()
      await writable.write(contents)
      await writable.close()
      return true
    } catch (error) {
      if (isAbortError(error)) return false
      throw error
    }
  }

  // Last resort (browser without File System Access API).
  const blob = new Blob([contents], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
  return true
}

/**
 * Open a JSON file via native Open dialog (Tauri) or browser file picker.
 * Returns null when the user cancels.
 */
export async function pickJsonFileText(): Promise<string | null> {
  if (isTauriRuntime()) {
    const selected = await open({
      multiple: false,
      filters: JSON_FILTER,
    })
    if (typeof selected !== "string" || !selected) return null
    return readTextFile(selected)
  }

  const win = window as SaveFilePickerWindow
  if (typeof win.showOpenFilePicker === "function") {
    try {
      const [handle] = await win.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: "JSON",
            accept: { "application/json": [".json"] },
          },
        ],
      })
      if (!handle) return null
      const file = await handle.getFile()
      return file.text()
    } catch (error) {
      if (isAbortError(error)) return null
      throw error
    }
  }

  return pickJsonViaInputElement()
}

function pickJsonViaInputElement(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = "application/json,.json"
    input.style.display = "none"
    let settled = false
    const finish = (value: string | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(value)
    }
    input.addEventListener("change", () => {
      const file = input.files?.[0]
      if (!file) {
        finish(null)
        return
      }
      void file.text().then((text) => finish(text), () => finish(null))
    })
    input.addEventListener("cancel", () => finish(null))
    document.body.appendChild(input)
    input.click()
  })
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError"
}
