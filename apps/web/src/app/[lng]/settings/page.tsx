"use client"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Panel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Stack,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import {
  IconBrandDiscord,
  IconCheck,
  IconCopy,
  IconDeviceDesktop,
  IconLeaf,
  IconMoon,
  IconPlant,
  IconRefresh,
  IconSnowflake,
  IconSun,
  IconSunHigh,
  IconUserCircle,
} from "@tabler/icons-react"
import type { SeasonHemisphere, SeasonSkinPreference } from "@osutourney/contracts"
import type { ApiKeyAccessMode, UserPreferencesPatch } from "@osutourney/api-client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, usePathname, useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { useAuth } from "@/features/auth/auth-provider"
import { auth } from "@/lib/api"
import { useNotify } from "@/components/notify/toast"
import { FormField } from "@/components/form-field"
import { DataTable } from "@/components/data-table"
import { useTheme } from "@/components/theme-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { APP_LOCALE_OPTIONS } from "@/lib/app-locales"
import { CountryFlag } from "@/components/country-flag"
import { replaceLocaleInPath, resolveLocale, type Locale } from "@osutourney/i18n"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { detectDeviceTimezone, listIanaTimezones } from "@/lib/tournament-timezone"
import { TIMEZONE_STORAGE_KEY } from "@/lib/user-preferences"
import { formatDate, formatDateTime } from "@/lib/format-date"
import { searchDiscordGuilds } from "@/features/discord/api"
import { listDashboardTournaments } from "@/features/dashboard/api"
import { asPagedList } from "@/lib/paged-list"
import "./settings.css"

type GuildOption = { id: string; name: string; is_admin?: boolean }
type TournamentOption = { id: number; name: string }

const TZ_KEY = TIMEZONE_STORAGE_KEY
const SETTINGS_TAB_KEY = "osutourney.settings.tab"
const SETTINGS_TABS = ["account", "preferences", "keys"] as const
type SettingsTab = (typeof SETTINGS_TABS)[number]

function isSettingsTab(value: string): value is SettingsTab {
  return (SETTINGS_TABS as readonly string[]).includes(value)
}

export default function SettingsPage() {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const pathname = usePathname()
  const router = useRouter()
  const { user, loading, login, refresh, devLogin } = useAuth()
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
  const [tzQuery, setTzQuery] = useState("")
  const [timezone, setTimezone] = useState("UTC")
  const [tab, setTab] = useState<SettingsTab>("account")

  useEffect(() => {
    const storedTz = localStorage.getItem(TZ_KEY)
    setTimezone(user?.timezone || storedTz?.trim() || detectDeviceTimezone())
  }, [user?.timezone])

  useEffect(() => {
    const storedTab = sessionStorage.getItem(SETTINGS_TAB_KEY)
    if (storedTab && isSettingsTab(storedTab)) setTab(storedTab)
  }, [])

  const activeLocale = resolveLocale(lng)

  const zones = useMemo(() => {
    const set = new Set(listIanaTimezones())
    set.add(timezone)
    set.add(detectDeviceTimezone())
    const q = tzQuery.trim().toLowerCase()
    return [...set]
      .sort((a, b) => a.localeCompare(b))
      .filter((z) => !q || z.toLowerCase().includes(q))
  }, [timezone, tzQuery])

  function selectTab(next: string) {
    if (!isSettingsTab(next)) return
    setTab(next)
    sessionStorage.setItem(SETTINGS_TAB_KEY, next)
  }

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
    enabled: Boolean(user) && (tab === "keys" || keyOpen),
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
    sessionStorage.setItem(SETTINGS_TAB_KEY, tab)
    router.push(replaceLocaleInPath(pathname, code))
  }

  if (loading) return <LoadingState />
  if (!user) {
    return (
      <Stack spacing="loose">
        <PageHeader title={t("settings.title")} description={t("settings.description")} />
        <EmptyState title={t("settings.signInRequired")} description={t("settings.signInHint")}>
          <Button onClick={() => login()}>{t("auth.loginDiscord")}</Button>
        </EmptyState>
        {process.env.NODE_ENV !== "production" ? (
          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("settings.devLogin")}</Text>
            </Panel.Header>
            <Panel.Body>
              <Toolbar>
                <Input value={devId} onChange={(e) => setDevId(e.target.value)} />
                <Button
                  onClick={() =>
                    void devLogin(devId)
                      .then(() => notify.success(t("settings.devLogin")))
                      .catch((e) => notify.error(e))
                  }
                >
                  {t("settings.devLogin")}
                </Button>
              </Toolbar>
            </Panel.Body>
          </Panel>
        ) : null}
      </Stack>
    )
  }

  const discordName = user.discordUsername || user.username || "—"
  const discordAvatar = user.discordAvatarUrl ?? user.avatarUrl
  const discordInitials = discordName.slice(0, 2).toUpperCase()
  const osuName = user.osuUsername?.trim() || (user.osuId ? `osu! #${user.osuId}` : "—")
  const osuAvatar =
    user.osuAvatarUrl ?? (user.osuId ? `https://a.ppy.sh/${user.osuId}` : null)
  const osuInitials = (user.osuUsername?.trim() || "osu").slice(0, 2).toUpperCase()
  const osuCountry = (user.osuCountryCode ?? user.countryCode)?.trim().toUpperCase() || null

  return (
    <Stack spacing="loose" className="user-settings">
      <PageHeader
        title={t("settings.title")}
        description={user.username}
        actions={
          <Button variant="outline" onClick={() => void refresh()}>
            {t("settings.refresh")}
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={selectTab}>
        <TabsList full>
          <TabsTrigger value="account">{t("settings.account")}</TabsTrigger>
          <TabsTrigger value="preferences">{t("settings.preferences")}</TabsTrigger>
          <TabsTrigger value="keys">{t("settings.keys")}</TabsTrigger>
        </TabsList>

        <TabsContent value="account">
          <div className="user-settings__account-grid">
            <Panel className="user-settings__account-card">
              <Panel.Body>
                <Stack spacing="tight">
                  <Stack row spacing="tight" style={{ alignItems: "center" }}>
                    <IconBrandDiscord />
                    <Text style={{ fontWeight: 600 }}>{t("settings.discordAccount")}</Text>
                  </Stack>
                  <div className="user-settings__account-hero">
                    <Avatar size="lg" className="user-settings__account-avatar">
                      <AvatarImage src={discordAvatar ?? undefined} alt="" />
                      <AvatarFallback>{discordInitials}</AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="user-settings__account-name">{discordName}</p>
                      <Text muted>@{discordName}</Text>
                    </div>
                  </div>
                  <dl className="user-settings__kv">
                    <div>
                      <dt>{t("settings.displayName")}</dt>
                      <dd>{discordName}</dd>
                    </div>
                    <div>
                      <dt>{t("settings.discordId")}</dt>
                      <dd>{user.discordId ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>User id</dt>
                      <dd>{user.id}</dd>
                    </div>
                  </dl>
                </Stack>
              </Panel.Body>
            </Panel>

            <Panel className="user-settings__account-card">
              <Panel.Body>
                <Stack spacing="tight">
                  <Stack row spacing="tight" style={{ alignItems: "center" }}>
                    <IconUserCircle />
                    <Text style={{ fontWeight: 600 }}>{t("settings.osuAccount")}</Text>
                  </Stack>
                  {user.osuId ? (
                    <>
                      <div className="user-settings__account-hero">
                        <Avatar size="lg" className="user-settings__account-avatar">
                          <AvatarImage src={osuAvatar ?? undefined} alt="" />
                          <AvatarFallback>{osuInitials}</AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="user-settings__account-name">{osuName}</p>
                          <Text muted>
                            <Link href={`/${lng}/users/${user.osuId}`}>
                              /users/{user.osuId}
                            </Link>
                          </Text>
                        </div>
                      </div>
                      <dl className="user-settings__kv">
                        <div>
                          <dt>{t("settings.osuUsername")}</dt>
                          <dd>{user.osuUsername?.trim() || "—"}</dd>
                        </div>
                        <div>
                          <dt>{t("settings.osuCountry")}</dt>
                          <dd>
                            {osuCountry ? (
                              <span className="user-settings__country">
                                <CountryFlag code={osuCountry} />
                                <span>{osuCountry}</span>
                              </span>
                            ) : (
                              t("settings.osuCountryUnknown")
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("settings.osuId")}</dt>
                          <dd>{user.osuId}</dd>
                        </div>
                      </dl>
                    </>
                  ) : (
                    <Stack spacing="tight">
                      <Text muted>{t("settings.linkOsuHint")}</Text>
                      <Button
                        variant="outline"
                        onClick={() => {
                          window.location.href = auth.osuLinkUrl(
                            `${window.location.origin}${window.location.pathname}`,
                          )
                        }}
                      >
                        {t("settings.linkOsu")}
                      </Button>
                    </Stack>
                  )}
                </Stack>
              </Panel.Body>
            </Panel>
          </div>
        </TabsContent>

        <TabsContent value="preferences">
          <Stack spacing="loose">
            <Panel>
              <Panel.Body>
                <FormField
                  label={t("settings.themeLabel")}
                  description={t("settings.themeHint")}
                  optionsHelp={(["light", "dark", "system"] as const).map((id) => ({
                    label: t(`theme.${id}`),
                    description: t(`settings.themeHelp.${id}`),
                  }))}
                >
                  <Toolbar>
                    {(
                      [
                        { id: "light" as const, icon: <IconSun /> },
                        { id: "dark" as const, icon: <IconMoon /> },
                        { id: "system" as const, icon: <IconDeviceDesktop /> },
                      ] as const
                    ).map((item) => (
                      <Button
                        key={item.id}
                        size="sm"
                        variant={theme === item.id ? "default" : "outline"}
                        onClick={() => {
                          if (theme === item.id) return
                          setTheme(item.id)
                          savePreferences.mutate({ theme: item.id })
                        }}
                      >
                        {item.icon}
                        {t(`theme.${item.id}`)}
                        {theme === item.id ? <IconCheck /> : null}
                      </Button>
                    ))}
                  </Toolbar>
                </FormField>
              </Panel.Body>
            </Panel>

            <Panel>
              <Panel.Body>
                <Stack spacing="loose">
                  <FormField
                    label={t("settings.seasonLabel")}
                    description={
                      resolvedSeason
                        ? t("settings.seasonHintActive", {
                            season: t(`settings.season.${resolvedSeason}`),
                          })
                        : t("settings.seasonHintOff")
                    }
                    optionsHelp={(
                      ["auto", "spring", "summer", "autumn", "winter", "off"] as const
                    ).map((id) => ({
                      label: t(`settings.season.${id}`),
                      description: t(`settings.seasonHelp.${id}`),
                    }))}
                  >
                    <Toolbar className="user-settings__season-row">
                      {(
                        [
                          { id: "auto" as const, icon: <IconDeviceDesktop /> },
                          { id: "spring" as const, icon: <IconPlant /> },
                          { id: "summer" as const, icon: <IconSunHigh /> },
                          { id: "autumn" as const, icon: <IconLeaf /> },
                          { id: "winter" as const, icon: <IconSnowflake /> },
                          { id: "off" as const, icon: null },
                        ] as const
                      ).map((item) => (
                        <Button
                          key={item.id}
                          size="sm"
                          variant={seasonSkin === item.id ? "default" : "outline"}
                          onClick={() => {
                            const next = item.id as SeasonSkinPreference
                            if (seasonSkin === next) return
                            setSeasonSkin(next)
                            savePreferences.mutate({ seasonSkin: next })
                          }}
                        >
                          {item.icon}
                          {t(`settings.season.${item.id}`)}
                          {seasonSkin === item.id ? <IconCheck /> : null}
                        </Button>
                      ))}
                    </Toolbar>
                  </FormField>

                  {seasonSkin === "auto" ? (
                    <FormField
                      label={t("settings.seasonHemisphereLabel")}
                      description={t("settings.seasonHemisphereHint")}
                      optionsHelp={(["north", "south"] as const).map((id) => ({
                        label: t(`settings.seasonHemisphere.${id}`),
                        description: t(`settings.seasonHemisphereHelp.${id}`),
                      }))}
                    >
                      <Toolbar>
                        {(["north", "south"] as const).map((id) => (
                          <Button
                            key={id}
                            size="sm"
                            variant={seasonHemisphere === id ? "default" : "outline"}
                            onClick={() => {
                              const next = id as SeasonHemisphere
                              if (seasonHemisphere === next) return
                              setSeasonHemisphere(next)
                              savePreferences.mutate({ seasonHemisphere: next })
                            }}
                          >
                            {t(`settings.seasonHemisphere.${id}`)}
                            {seasonHemisphere === id ? <IconCheck /> : null}
                          </Button>
                        ))}
                      </Toolbar>
                    </FormField>
                  ) : null}
                </Stack>
              </Panel.Body>
            </Panel>

            <Panel>
              <Panel.Body>
                <FormField
                  label={t("settings.languageLabel")}
                  description={t("settings.languageHint")}
                  optionsHelp={APP_LOCALE_OPTIONS.map(({ code, label }) => ({
                    label,
                    description: t(`settings.languageHelp.${code}`),
                  }))}
                >
                  <Toolbar className="user-settings__locale-row">
                    {APP_LOCALE_OPTIONS.map(({ code, label, region }) => (
                      <Button
                        key={code}
                        size="sm"
                        variant={activeLocale === code ? "default" : "outline"}
                        onClick={() => switchLocale(code)}
                      >
                        <CountryFlag code={region} circle size={16} />
                        {label}
                        {activeLocale === code ? <IconCheck /> : null}
                      </Button>
                    ))}
                  </Toolbar>
                </FormField>
              </Panel.Body>
            </Panel>

            <Panel>
              <Panel.Body>
                <Stack spacing="tight">
                  <FormField
                    label={t("settings.timezoneLabel")}
                    description={t("settings.timezoneHint")}
                  >
                    <Input
                      value={tzQuery}
                      onChange={(e) => setTzQuery(e.target.value)}
                      placeholder={timezone}
                    />
                  </FormField>
                  <div className="user-settings__tz-list">
                    {zones.map((z) => (
                      <Button
                        key={z}
                        size="sm"
                        variant={timezone === z ? "default" : "ghost"}
                        className="user-settings__tz-item"
                        onClick={() => {
                          if (timezone === z) return
                          setTimezone(z)
                          localStorage.setItem(TZ_KEY, z)
                          savePreferences.mutate({ timezone: z })
                        }}
                      >
                        {z}
                        {timezone === z ? <IconCheck /> : null}
                      </Button>
                    ))}
                  </div>
                </Stack>
              </Panel.Body>
            </Panel>

            <Panel>
              <Panel.Body>
                <Stack spacing="tight">
                  <Text style={{ fontWeight: 600 }}>{t("settings.cookiesLabel")}</Text>
                  <Text muted>{t("settings.cookiesHint")}</Text>
                  <Button
                    size="sm"
                    variant="outline"
                    render={<Link href={`/${lng}/cookies`} />}
                  >
                    {t("settings.cookiesOpen")}
                  </Button>
                </Stack>
              </Panel.Body>
            </Panel>
          </Stack>
        </TabsContent>

        <TabsContent value="keys">
          <Stack spacing="loose">
            <Toolbar>
              <Button onClick={openCreateKey}>{t("settings.createKey")}</Button>
            </Toolbar>
            {createdKey ? (
              <Panel variant="muted" tight>
                <Stack spacing="tight">
                  <Text style={{ fontWeight: 600 }}>{t("settings.newKeyTitle")}</Text>
                  <Text muted>{t("settings.copyOnce")}</Text>
                  <Toolbar>
                    <Input readOnly value={createdKey} onFocus={(e) => e.currentTarget.select()} />
                    <Button size="sm" variant="outline" onClick={() => void copyCreatedKey()}>
                      <IconCopy />
                      {t("settings.copy")}
                    </Button>
                    <Button size="sm" onClick={() => setCreatedKey(null)}>
                      {t("settings.dismiss")}
                    </Button>
                  </Toolbar>
                </Stack>
              </Panel>
            ) : null}
            <DataTable
              loading={keys.isLoading}
              rows={((keys.data ?? []) as Record<string, unknown>[])}
              emptyTitle={t("settings.noKeys")}
              columns={[
                {
                  key: "name",
                  header: t("common.name"),
                  cell: (row) => String(row.name ?? row.id),
                },
                {
                  key: "guild_id",
                  header: t("settings.keyGuildCol"),
                  cell: (row) => {
                    const gid = String(row.guild_id ?? "")
                    if (!gid) return "—"
                    return guildNameById.get(gid) || gid
                  },
                },
                {
                  key: "access_mode",
                  header: t("settings.keyModeCol"),
                  cell: (row) =>
                    row.access_mode === "write"
                      ? t("settings.keyAccessWrite")
                      : t("settings.keyAccessRead"),
                },
                {
                  key: "tournament_ids",
                  header: t("settings.keyScopeCol"),
                  cell: (row) => {
                    const ids = row.tournament_ids
                    if (ids == null) return t("settings.keyScopeAll")
                    if (Array.isArray(ids)) return String(ids.length)
                    return "—"
                  },
                },
                {
                  key: "revoked",
                  header: t("common.status"),
                  cell: (row) =>
                    row.revoked ? t("settings.keyRevoked") : t("settings.keyActive"),
                },
                {
                  key: "lastUsedAt",
                  header: t("settings.lastUsed"),
                  cell: (row) =>
                    row.lastUsedAt
                      ? formatDateTime(String(row.lastUsedAt), { locale: lng })
                      : t("settings.neverUsed"),
                },
                {
                  key: "createdAt",
                  header: t("settings.createdAt"),
                  cell: (row) => formatDate(String(row.createdAt), { locale: lng }),
                },
              ]}
              actions={(row) =>
                row.revoked ? null : (
                  <Toolbar>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={regenerateKey.isPending}
                      onClick={() => void confirmKeyAction("regenerate", Number(row.id))}
                    >
                      <IconRefresh />
                      {t("settings.regenerate")}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      loading={revokeKey.isPending}
                      onClick={() => void confirmKeyAction("revoke", Number(row.id))}
                    >
                      {t("settings.revoke")}
                    </Button>
                  </Toolbar>
                )
              }
            />
          </Stack>
        </TabsContent>
      </Tabs>

      <Dialog open={keyOpen} onOpenChange={setKeyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("settings.createKeyTitle")}</DialogTitle>
            <DialogDescription>{t("settings.createKeyDesc")}</DialogDescription>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField label={t("settings.keyName")} description={t("settings.keyNameHint")}>
              <Input value={keyName} onChange={(e) => setKeyName(e.target.value)} />
            </FormField>
            <FormField label={t("settings.keyGuild")} description={t("settings.keyGuildHint")}>
              {(adminGuilds.data ?? []).length === 0 && !adminGuilds.isLoading ? (
                <EmptyState
                  title={t("settings.noAdminGuilds")}
                  description={t("settings.noAdminGuildsHint")}
                />
              ) : (
                <Select
                  value={keyGuildId || undefined}
                  onValueChange={(value) => {
                    setKeyGuildId(value ?? "")
                    setKeyAllTournaments(true)
                    setKeyTournamentIds([])
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("settings.keyGuildPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(adminGuilds.data ?? []).map((guild) => (
                      <SelectItem key={String(guild.id)} value={String(guild.id)}>
                        {String(guild.name || guild.id)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            {keyGuildId ? (
              <FormField
                label={t("settings.keyTournaments")}
                description={t("settings.keyTournamentsHint")}
              >
                <Stack spacing="tight">
                  <label className="user-settings__check-row">
                    <Checkbox
                      checked={keyAllTournaments}
                      onCheckedChange={(checked) => {
                        const on = checked === true
                        setKeyAllTournaments(on)
                        if (on) setKeyTournamentIds([])
                      }}
                    />
                    <span>{t("settings.keyTournamentsAll")}</span>
                  </label>
                  {!keyAllTournaments ? (
                    <Stack spacing="tight" className="user-settings__tournament-list">
                      <Text muted>{t("settings.keyTournamentsSelected")}</Text>
                      {(guildTournaments.data ?? []).map((tournament) => (
                        <label key={tournament.id} className="user-settings__check-row">
                          <Checkbox
                            checked={keyTournamentIds.includes(tournament.id)}
                            onCheckedChange={(checked) =>
                              toggleTournament(tournament.id, checked === true)
                            }
                          />
                          <span>{tournament.name}</span>
                        </label>
                      ))}
                    </Stack>
                  ) : null}
                </Stack>
              </FormField>
            ) : null}
            <FormField label={t("settings.keyAccessMode")} description={t("settings.keyAccessHint")}>
              <label className="user-settings__check-row">
                <Switch
                  checked={keyAccessMode === "write"}
                  onCheckedChange={(checked) =>
                    setKeyAccessMode(checked ? "write" : "read")
                  }
                />
                <span>
                  {keyAccessMode === "write"
                    ? t("settings.keyAccessWrite")
                    : t("settings.keyAccessRead")}
                </span>
              </label>
            </FormField>
            <Toolbar>
              <Button variant="outline" onClick={() => setKeyOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                disabled={
                  !keyName.trim()
                  || !keyGuildId
                  || (!keyAllTournaments && keyTournamentIds.length === 0)
                }
                loading={createKey.isPending}
                onClick={() => createKey.mutate()}
              >
                {t("settings.createKey")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </Stack>
  )
}
