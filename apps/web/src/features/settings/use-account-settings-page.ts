"use client"

import type { ApiKeyAccessMode, UserPreferencesPatch } from "@osutourney/api-client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, usePathname, useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { useAuth } from "@/features/auth/auth-provider"
import { auth } from "@/lib/api"
import { useNotify } from "@/components/notify/toast"
import { useTheme } from "@/components/theme-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { replaceLocaleInPath, resolveLocale, type Locale } from "@osutourney/i18n"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { detectDeviceTimezone, listIanaTimezones } from "@/lib/tournament-timezone"
import { searchDiscordGuilds } from "@/features/discord/api"
import { listDashboardTournaments } from "@/lib/dashboard-api"
import { asPagedList } from "@/lib/paged-list"
import { type GuildOption, type TournamentOption, TZ_KEY } from "@/features/settings/settings-options"

export function useAccountSettingsPage() {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const pathname = usePathname()
  const router = useRouter()
  const { user, loading, login, linkProvider, refresh, devLogin } = useAuth()
  const {
    theme,
    setTheme,
    seasonSkin,
    setSeasonSkin,
    seasonHemisphere,
    setSeasonHemisphere,
    resolvedSeason,
  } = useTheme()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const [keyName, setKeyName] = useState("default")
  const [keyGuildId, setKeyGuildId] = useState("")
  const [keyAllTournaments, setKeyAllTournaments] = useState(true)
  const [keyTournamentIds, setKeyTournamentIds] = useState<number[]>([])
  const [keyAccessMode, setKeyAccessMode] = useState<ApiKeyAccessMode>("read")
  const [keyOpen, setKeyOpen] = useState(false)
  const [devId, setDevId] = useState("dev-user-1")
  const [createdKey, setCreatedKey] = useState<string | null>(null)
  const [timezone, setTimezone] = useState("UTC")
  const [keysOpen, setKeysOpen] = useState(false)

  useEffect(() => {
    const storedTz = localStorage.getItem(TZ_KEY)
    setTimezone(user?.timezone || storedTz?.trim() || detectDeviceTimezone())
  }, [user?.timezone])

  const activeLocale = resolveLocale(lng)

  const zones = useMemo(
    () => [...new Set([timezone, detectDeviceTimezone(), ...listIanaTimezones()])].sort((a, b) => a.localeCompare(b)),
    [timezone],
  )

  const keys = useQuery({
    queryKey: ["api-keys"],
    queryFn: () => auth.listApiKeys(),
    enabled: Boolean(user),
  })

  const adminGuilds = useQuery({
    queryKey: ["settings-api-key-guilds"],
    queryFn: async () => {
      const res = await searchDiscordGuilds({})
      const items = asPagedList<GuildOption>(res).items
      return items.filter((g) => g.is_admin === true && String(g.id || "").trim())
    },
    enabled: Boolean(user) && (keysOpen || keyOpen),
    staleTime: 60_000,
  })

  const guildTournaments = useQuery({
    queryKey: ["settings-api-key-tournaments", keyGuildId],
    queryFn: async () => {
      const res = await listDashboardTournaments({ guildId: keyGuildId, limit: "200" })
      return asPagedList<TournamentOption>(res).items
        .map((row) => ({
          id: Number(row.id),
          name: String(row.name ?? row.id),
        }))
        .filter((row) => Number.isInteger(row.id) && row.id > 0)
    },
    enabled: Boolean(user) && Boolean(keyGuildId) && keyOpen,
  })

  const createKey = useMutation({
    mutationFn: () => {
      if (!keyGuildId.trim()) throw new Error(t("settings.keyCreateNeedsGuild"))
      if (!keyAllTournaments && keyTournamentIds.length === 0) {
        throw new Error(t("settings.keyCreateNeedsTournaments"))
      }
      return auth.createApiKey({
        name: keyName.trim(),
        guild_id: keyGuildId,
        access_mode: keyAccessMode,
        tournament_ids: keyAllTournaments ? "all" : keyTournamentIds,
      })
    },
    onSuccess: (res) => {
      setCreatedKey(res.key)
      setKeyOpen(false)
      setKeysOpen(true)
      notify.success(t("settings.createKey"))
      void qc.invalidateQueries({ queryKey: ["api-keys"] })
    },
    onError: (e) => notify.error(e),
  })

  function openCreateKey() {
    setKeyName("default")
    setKeyGuildId("")
    setKeyAllTournaments(true)
    setKeyTournamentIds([])
    setKeyAccessMode("read")
    setKeyOpen(true)
  }

  function pickTimezone(next: string) {
    if (!next || next === timezone) return
    setTimezone(next)
    localStorage.setItem(TZ_KEY, next)
    savePreferences.mutate({ timezone: next })
  }

  function toggleTournament(id: number, checked: boolean) {
    setKeyTournamentIds((prev) => {
      if (checked) return prev.includes(id) ? prev : [...prev, id]
      return prev.filter((value) => value !== id)
    })
  }

  const guildNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const guild of adminGuilds.data ?? []) {
      map.set(String(guild.id), String(guild.name || guild.id))
    }
    return map
  }, [adminGuilds.data])

  const revokeKey = useMutation({
    mutationFn: (id: number) => auth.revokeApiKey(id),
    onSuccess: () => {
      notify.success(t("settings.revoke"))
      void qc.invalidateQueries({ queryKey: ["api-keys"] })
    },
    onError: (e) => notify.error(e),
  })

  const regenerateKey = useMutation({
    mutationFn: (id: number) => auth.regenerateApiKey(id),
    onSuccess: (res) => {
      setCreatedKey(res.key)
      notify.success(t("settings.regenerate"))
      void qc.invalidateQueries({ queryKey: ["api-keys"] })
    },
    onError: (e) => notify.error(e),
  })

  const savePreferences = useMutation({
    mutationFn: (patch: UserPreferencesPatch) => auth.updatePreferences(patch),
    onSuccess: () => {
      notify.success(t("settings.saved"))
      void refresh()
    },
    onError: (e) => notify.error(e),
  })

  async function confirmKeyAction(
    kind: "regenerate" | "revoke",
    id: number,
  ) {
    const ok = await feedback.confirm({
      title: t(kind === "regenerate" ? "settings.regenerateTitle" : "settings.revokeTitle"),
      description: t(kind === "regenerate" ? "settings.regenerateBody" : "settings.revokeBody"),
      confirmLabel: t(kind === "regenerate" ? "settings.regenerate" : "settings.revoke"),
      destructive: true,
    })
    if (!ok) return
    if (kind === "regenerate") regenerateKey.mutate(id)
    else revokeKey.mutate(id)
  }

  async function copyCreatedKey() {
    if (!createdKey) return
    try {
      await navigator.clipboard.writeText(createdKey)
      notify.success(t("settings.copied"))
    } catch (e) {
      notify.error(e)
    }
  }

  function switchLocale(code: Locale) {
    if (code === activeLocale) return
    router.push(replaceLocaleInPath(pathname, code))
  }

  return {
    lng,
    t,
    user,
    loading,
    login,
    linkProvider,
    refresh,
    devLogin,
    theme,
    setTheme,
    seasonSkin,
    setSeasonSkin,
    seasonHemisphere,
    setSeasonHemisphere,
    resolvedSeason,
    notify,
    keyName,
    setKeyName,
    keyGuildId,
    setKeyGuildId,
    keyAllTournaments,
    setKeyAllTournaments,
    keyTournamentIds,
    setKeyTournamentIds,
    keyAccessMode,
    setKeyAccessMode,
    keyOpen,
    setKeyOpen,
    devId,
    setDevId,
    createdKey,
    setCreatedKey,
    timezone,
    keysOpen,
    setKeysOpen,
    activeLocale,
    zones,
    keys,
    adminGuilds,
    guildTournaments,
    createKey,
    openCreateKey,
    pickTimezone,
    toggleTournament,
    guildNameById,
    revokeKey,
    regenerateKey,
    savePreferences,
    confirmKeyAction,
    copyCreatedKey,
    switchLocale,
  }
}

export type AccountSettingsPageModel = ReturnType<typeof useAccountSettingsPage>
