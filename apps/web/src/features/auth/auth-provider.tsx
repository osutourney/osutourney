"use client"

import { isApiError, type AuthUser, type LinkProvider } from "@osutourney/api-client"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { auth } from "@/lib/api"
import { takeEarlySession } from "./early-session"

type AuthContextValue = {
  user: AuthUser | null
  loading: boolean
  refresh: () => Promise<void>
  login: (returnTo?: string) => void
  linkProvider: (provider: LinkProvider) => Promise<void>
  logout: () => Promise<void>
  devLogin: (discordId: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** `/auth/me` returns bigint PKs as JSON numbers; UI/map keys expect string ids. */
function normalizeAuthUser(me: AuthUser): AuthUser {
  return { ...me, id: String(me.id) }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const me = await auth.me()
      setUser(normalizeAuthUser(me))
    } catch (error) {
      if (isApiError(error) && (error.status === 401 || error.status === 403)) {
        setUser(null)
        return
      }
      setUser(null)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const early = await takeEarlySession()
        if (early) setUser(early.user && normalizeAuthUser(early.user))
        else await refresh()
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [refresh])

  const login = useCallback((returnTo?: string) => {
    window.location.href = auth.osuLoginUrl(
      returnTo ?? `${window.location.origin}${window.location.pathname}`,
    )
  }, [])

  /** Linking is a page navigation, so renew the short access cookie first or the API answers 401. */
  const linkProvider = useCallback(async (provider: LinkProvider) => {
    const returnTo = `${window.location.origin}${window.location.pathname}`
    try {
      await auth.me()
    } catch {
      login(returnTo)
      return
    }
    window.location.href = auth.linkUrl(provider, returnTo)
  }, [login])

  const logout = useCallback(async () => {
    await auth.logout()
    setUser(null)
  }, [])

  const devLogin = useCallback(
    async (discordId: string) => {
      const me = await auth.devLogin(discordId)
      setUser(normalizeAuthUser(me))
    },
    [],
  )

  const value = useMemo(
    () => ({ user, loading, refresh, login, linkProvider, logout, devLogin }),
    [user, loading, refresh, login, linkProvider, logout, devLogin],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within AuthProvider")
  return ctx
}
