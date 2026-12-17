"use client"

import { useEffect, useRef } from "react"
import { useTheme } from "@/components/theme-provider"
import { useAuth } from "@/features/auth/auth-provider"
import {
  readServerSeasonHemisphere,
  readServerSeasonSkin,
  readServerTheme,
  TIMEZONE_STORAGE_KEY,
} from "@/lib/user-preferences"

/** Applies the signed-in user's saved preferences once per session (server wins over local cache). */
export function PreferencesSync() {
  const { user } = useAuth()
  const { theme, setTheme, seasonSkin, setSeasonSkin, seasonHemisphere, setSeasonHemisphere } =
    useTheme()
  const syncedFor = useRef<string | null>(null)

  useEffect(() => {
    if (!user || syncedFor.current === user.id) return
    syncedFor.current = user.id
    const serverTheme = readServerTheme(user)
    if (serverTheme && serverTheme !== theme) setTheme(serverTheme)
    const serverSeason = readServerSeasonSkin(user)
    if (serverSeason && serverSeason !== seasonSkin) setSeasonSkin(serverSeason)
    const serverHemi = readServerSeasonHemisphere(user)
    if (serverHemi && serverHemi !== seasonHemisphere) setSeasonHemisphere(serverHemi)
    if (user.timezone) localStorage.setItem(TIMEZONE_STORAGE_KEY, user.timezone)
  }, [
    user,
    theme,
    setTheme,
    seasonSkin,
    setSeasonSkin,
    seasonHemisphere,
    setSeasonHemisphere,
  ])

  return null
}
