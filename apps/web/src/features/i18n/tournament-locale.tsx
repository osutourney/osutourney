"use client"

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useParams, usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { resolveLocale, type Locale } from "@osutourney/i18n"
import { getTournament } from "@/features/dashboard/api"
import { getSiteTournament } from "@/features/site/api"
import { readTournamentLanguage } from "@/features/settings/config"
import { asRecord } from "@/lib/format-record"

type TournamentLocaleValue = {
  /** Locale configured on the tournament; null falls back to the URL locale. */
  locale: Locale | null
  setLocale: (locale: Locale | null) => void
}

const TournamentLocaleContext = createContext<TournamentLocaleValue>({
  locale: null,
  setLocale: () => undefined,
})

export function useTournamentLocale() {
  return useContext(TournamentLocaleContext)
}

/**
 * The tournament owns the content/UI language. It is synced from the route's
 * tournament and can be changed from tournament Settings; the URL locale is
 * only a fallback for routes outside a tournament.
 */
export function TournamentLocaleProvider({ children }: { children: ReactNode }) {
  const params = useParams<{ tournament_id?: string }>()
  const pathname = usePathname()
  const tournamentId = params.tournament_id
  const isDashboard = typeof pathname === "string" && pathname.includes("/dashboard/")

  const [locale, setLocale] = useState<Locale | null>(null)

  const tournament = useQuery({
    queryKey: ["tournament-locale", tournamentId, isDashboard ? "dash" : "site"],
    queryFn: async () => {
      if (!tournamentId) return null
      try {
        return isDashboard
          ? await getTournament(tournamentId)
          : await getSiteTournament(tournamentId)
      } catch {
        return null
      }
    },
    enabled: Boolean(tournamentId),
    retry: false,
  })

  useEffect(() => {
    const data = tournament.data
    if (!data) {
      // This provider outlives the tournament routes: drop its language on the way out.
      if (!tournamentId) setLocale(null)
      return
    }
    const raw =
      (data as Record<string, unknown>).settings ??
      asRecord(asRecord((data as Record<string, unknown>).tournament)?.settings)
    setLocale(readTournamentLanguage(raw))
  }, [tournament.data, tournamentId])

  const value = useMemo(
    () => ({ locale, setLocale: (next: Locale | null) => setLocale(next) }),
    [locale],
  )

  return <TournamentLocaleContext.Provider value={value}>{children}</TournamentLocaleContext.Provider>
}

/** Resolve the effective locale: tournament setting wins over URL/locale props. */
export function useEffectiveLocale(lngProp?: string): Locale {
  const { locale } = useTournamentLocale()
  const params = useParams<{ lng?: string }>()
  const fromContext = locale ? resolveLocale(locale) : null
  const fromProp = lngProp ? resolveLocale(lngProp) : null
  const fromRoute = params?.lng ? resolveLocale(params.lng) : null
  return (fromContext ?? fromProp ?? fromRoute ?? "en") as Locale
}
