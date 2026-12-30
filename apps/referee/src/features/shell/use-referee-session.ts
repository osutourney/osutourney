import { ApiError } from "@osutourney/api-client"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { openUrl } from "@tauri-apps/plugin-opener"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { isTauriRuntime } from "../../lib/irc-bridge"
import { createRefereeRemoteClient, DEFAULT_API_URL } from "../../lib/remote-api"
import {
  clearRefreshToken,
  loadRefreshToken,
  saveRefreshToken,
  takeDesktopCodeFromUrl,
} from "../../lib/session-store"

/** Desktop sign-in: stored refresh token, OAuth return, API client and current user. */
export function useRefereeSession() {
  const qc = useQueryClient()
  const [accessToken, setAccessToken] = useState<string>("")
  const [authReady, setAuthReady] = useState(false)
  const refreshInFlightRef = useRef<Promise<string | null> | null>(null)

  const persistTokenPair = useCallback(async (pair: { accessToken: string; refreshToken: string }) => {
    setAccessToken(pair.accessToken)
    await saveRefreshToken(pair.refreshToken)
  }, [])

  /** Rotate stored refresh JWT → access Bearer (Tauri + Vite). */
  const refreshDesktopSession = useCallback(async (): Promise<string | null> => {
    if (refreshInFlightRef.current) return refreshInFlightRef.current
    const job = (async () => {
      try {
        const refreshToken = await loadRefreshToken()
        if (!refreshToken) return null
        const anonClient = createRefereeRemoteClient({ apiUrl: DEFAULT_API_URL })
        const pair = await anonClient.desktopRefresh(refreshToken)
        await persistTokenPair(pair)
        return pair.accessToken
      } catch (error) {
        console.warn("Referee session refresh failed:", error)
        // Only a refused token ends the session: losing the network mid-match must not sign out.
        if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429) {
          await clearRefreshToken()
          setAccessToken("")
        }
        return null
      } finally {
        refreshInFlightRef.current = null
      }
    })()
    refreshInFlightRef.current = job
    return job
  }, [persistTokenPair])

  const remote = useMemo(
    () =>
      createRefereeRemoteClient({
        apiUrl: DEFAULT_API_URL,
        apiKey: accessToken || undefined,
        onDesktopRefresh: refreshDesktopSession,
      }),
    [accessToken, refreshDesktopSession],
  )

  const meQuery = useQuery({
    queryKey: ["ref-me", accessToken],
    queryFn: () => remote.auth.me(),
    enabled: authReady && Boolean(accessToken),
    retry: false,
  })

  // OAuth return (?desktopCode=) then restore from localStorage / keychain
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const codeFromUrl = takeDesktopCodeFromUrl()
        if (codeFromUrl) {
          const anonClient = createRefereeRemoteClient({ apiUrl: DEFAULT_API_URL })
          // Always persist — React Strict Mode may cancel before setAuthReady.
          const pair = await anonClient.desktopExchange(codeFromUrl)
          await persistTokenPair(pair)
          return
        }
        await refreshDesktopSession()
      } catch (error) {
        console.error("Referee session bootstrap failed:", error)
      } finally {
        if (!cancelled) setAuthReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
    // Intentionally once on mount: token bootstrap must not re-run on callback identity churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only session restore
  }, [])

  // Tauri loopback OAuth → same token persistence as Vite ?desktopCode=
  useEffect(() => {
    if (!isTauriRuntime()) return
    let unlisten: (() => void) | undefined
    void listen<string>("auth:desktop-code", async (ev) => {
      try {
        const anonClient = createRefereeRemoteClient({ apiUrl: DEFAULT_API_URL })
        const pair = await anonClient.desktopExchange(ev.payload)
        await persistTokenPair(pair)
        void qc.invalidateQueries({ queryKey: ["ref-me"] })
      } catch (err) {
        console.error("Desktop OAuth exchange failed:", err)
      }
    }).then((fn) => {
      unlisten = fn
    })
    return () => {
      unlisten?.()
    }
  }, [qc, persistTokenPair])

  async function openLogin() {
    if (isTauriRuntime()) {
      const callbackUrl = await invoke<string>("auth_start_loopback")
      const loginUrl = remote.auth.osuLoginUrl(callbackUrl)
      await openUrl(loginUrl)
      return
    }
    // Same-window return so `?desktopCode=` lands on this document.
    window.location.assign(remote.auth.osuLoginUrl(window.location.origin))
  }

  /** `onSignedOut` runs in the same tick as the token reset, so both render together. */
  async function signOut(onSignedOut: () => void) {
    await clearRefreshToken()
    setAccessToken("")
    onSignedOut()
    void qc.invalidateQueries({ queryKey: ["ref-me"] })
  }

  return {
    accessToken,
    authReady,
    remote,
    user: meQuery.data ?? null,
    openLogin,
    signOut,
  }
}
