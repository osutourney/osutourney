import { invoke } from "@tauri-apps/api/core"
import { isTauriRuntime } from "./irc-bridge"

/** Refresh JWT for desktop / Vite referee sessions (Bearer auth). */
const REFRESH_STORAGE_KEY = "osutourney.referee.refreshToken"

async function loadKeychainRefreshToken(): Promise<string | null> {
  if (!isTauriRuntime()) return null
  try {
    const token = await invoke<string | null>("auth_load_refresh_token")
    return typeof token === "string" && token.trim() ? token.trim() : null
  } catch (error) {
    console.warn("Referee keychain load failed:", error)
    return null
  }
}

async function saveKeychainRefreshToken(token: string): Promise<void> {
  if (!isTauriRuntime()) return
  try {
    await invoke("auth_save_refresh_token", { token })
  } catch (error) {
    console.warn("Referee keychain save failed:", error)
  }
}

async function clearKeychainRefreshToken(): Promise<void> {
  if (!isTauriRuntime()) return
  try {
    await invoke("auth_clear_refresh_token")
  } catch (error) {
    console.warn("Referee keychain clear failed:", error)
  }
}

function loadLocalRefreshToken(): string | null {
  try {
    const token = localStorage.getItem(REFRESH_STORAGE_KEY)
    return typeof token === "string" && token.trim() ? token.trim() : null
  } catch {
    return null
  }
}

function saveLocalRefreshToken(token: string): void {
  try {
    localStorage.setItem(REFRESH_STORAGE_KEY, token)
  } catch (error) {
    console.warn("Referee localStorage save failed:", error)
  }
}

function clearLocalRefreshToken(): void {
  try {
    localStorage.removeItem(REFRESH_STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

/** Prefer OS keychain when present; always keep localStorage as durable fallback. */
export async function loadRefreshToken(): Promise<string | null> {
  const fromKeychain = await loadKeychainRefreshToken()
  if (fromKeychain) {
    saveLocalRefreshToken(fromKeychain)
    return fromKeychain
  }
  return loadLocalRefreshToken()
}

export async function saveRefreshToken(token: string): Promise<void> {
  const trimmed = token.trim()
  if (!trimmed) return
  saveLocalRefreshToken(trimmed)
  await saveKeychainRefreshToken(trimmed)
}

export async function clearRefreshToken(): Promise<void> {
  clearLocalRefreshToken()
  await clearKeychainRefreshToken()
}

/** Pull `desktopCode` from the current URL (Vite OAuth return) and strip it. */
export function takeDesktopCodeFromUrl(): string | null {
  try {
    const url = new URL(window.location.href)
    const code = url.searchParams.get("desktopCode")?.trim() || null
    if (!code) return null
    url.searchParams.delete("desktopCode")
    const next = `${url.pathname}${url.search}${url.hash}`
    window.history.replaceState({}, "", next)
    return code
  } catch {
    return null
  }
}
