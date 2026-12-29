"use client"

import "@osutourney/i18n/dashboard"
import {
  Button,
  Combobox,
  EmptyState,
  IconButton,
  Input,
  LoadingState,
  PageHeader,
  Panel,
  PropGrid,
  Section,
  Segmented,
  Stack,
  Text,
  Toolbar,
} from '@osutourney/ui';
import {
  IconBrandDiscord,
  IconCookie,
  IconCurrentLocation,
  IconExternalLink,
  IconRefresh,
  IconUserCircle,
} from '@tabler/icons-react';
import type { SeasonHemisphere, SeasonSkinPreference } from '@osutourney/contracts/seasonal-skin';
import type { ApiKeyAccessMode, UserPreferencesPatch } from "@osutourney/api-client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, usePathname, useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from "@/features/auth/auth-provider"
import { auth } from "@/lib/api"
import { useNotify } from "@/components/notify/toast"
import { FormField } from "@/components/form-field"
import { useTheme } from "@/components/theme-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { APP_LOCALE_OPTIONS } from "@/lib/app-locales"
import { CountryFlag } from "@/components/country-flag"
import { replaceLocaleInPath, resolveLocale, type Locale } from "@osutourney/i18n"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { detectDeviceTimezone, listIanaTimezones } from "@/lib/tournament-timezone"
import { searchDiscordGuilds } from "@/features/discord/api"
import { listDashboardTournaments } from "@/features/dashboard/api"
import { asPagedList } from "@/lib/paged-list"
import "./settings.css"
import { AccountRow } from '../../../features/settings/account-row';
import { type GuildOption, type TournamentOption, TZ_KEY, THEME_OPTIONS, SEASON_OPTIONS } from '../../../features/settings/settings-options';
import { ApiKeysSection } from '../../../features/settings/api-keys-section';
import { ApiKeyDialog } from '../../../features/settings/api-key-dialog';

export default function SettingsPage() {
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

  if (loading) return <LoadingState />
  if (!user) {
    return (
      <Stack spacing="loose">
        <PageHeader title={t("settings.title")} description={t("settings.description")} />
        <EmptyState title={t("settings.signInRequired")} description={t("settings.signInHint")}>
          <Button onClick={() => login()}>{t("auth.loginOsu")}</Button>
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

  const discordName = user.discordUsername || "—"
  const discordInitials = discordName.slice(0, 2).toUpperCase()
  const osuName = user.osuUsername?.trim() || (user.osuId ? `osu! #${user.osuId}` : "—")
  const osuAvatar =
    user.osuAvatarUrl ?? (user.osuId ? `https://a.ppy.sh/${user.osuId}` : null)
  const osuInitials = (user.osuUsername?.trim() || "osu").slice(0, 2).toUpperCase()
  const osuCountry = (user.osuCountryCode ?? user.countryCode)?.trim().toUpperCase() || null

  const keyRows = (keys.data ?? []) as Record<string, unknown>[]
  const activeKeys = keyRows.filter((row) => !row.revoked).length

  return (
    <Stack spacing="loose" className="user-settings">
      <PageHeader title={t("settings.title")} description={t("settings.description")} />

      <Section
        title={t("settings.account")}
        actions={
          <IconButton
            variant="ghost"
            aria-label={t("settings.refresh")}
            title={t("settings.refresh")}
            onClick={() => void refresh()}
          >
            <IconRefresh size={18} />
          </IconButton>
        }
      >
        <div className="user-settings__accounts">
          {user.osuId ? (
            <AccountRow
              icon={<IconUserCircle size={16} />}
              service={t("settings.osuAccount")}
              avatar={osuAvatar}
              initials={osuInitials}
              name={osuName}
              flag={osuCountry ? <CountryFlag code={osuCountry} /> : null}
              meta={[
                { label: t("settings.osuId"), value: String(user.osuId) },
                { label: "User id", value: String(user.id) },
                {
                  label: t("settings.osuCountry"),
                  value: osuCountry ?? t("settings.osuCountryUnknown"),
                },
              ]}
              action={
                <IconButton
                  variant="ghost"
                  aria-label={t("settings.openProfile")}
                  title={t("settings.openProfile")}
                  render={<Link href={`/${lng}/users/${user.osuId}`} />}
                >
                  <IconExternalLink size={18} />
                </IconButton>
              }
            />
          ) : (
            <div className="user-settings__account user-settings__account--empty">
              <span className="user-settings__account-service">
                <IconUserCircle size={16} />
                {t("settings.osuAccount")}
              </span>
              <Text muted>{t("settings.linkOsuHint")}</Text>
              <Button
                size="sm"
                onClick={() => void linkProvider("osu")}
              >
                {t("settings.linkOsu")}
              </Button>
            </div>
          )}
          {user.discordId ? (
            <AccountRow
              icon={<IconBrandDiscord size={16} />}
              service={t("settings.discordAccount")}
              avatar={user.discordAvatarUrl}
              initials={discordInitials}
              name={discordName}
              meta={[{ label: t("settings.discordId"), value: user.discordId }]}
              action={
                <IconButton
                  variant="ghost"
                  aria-label={t("settings.reconnectDiscord")}
                  title={t("settings.reconnectDiscord")}
                  onClick={() => void linkProvider("discord")}
                >
                  <IconRefresh size={18} />
                </IconButton>
              }
            />
          ) : (
            <div className="user-settings__account user-settings__account--empty">
              <span className="user-settings__account-service">
                <IconBrandDiscord size={16} />
                {t("settings.discordAccount")}
              </span>
              <Text muted>{t("settings.linkDiscordHint")}</Text>
              <Button size="sm" onClick={() => void linkProvider("discord")}>
                {t("auth.linkDiscord")}
              </Button>
            </div>
          )}
        </div>
      </Section>

      <Section title={t("settings.appearance")}>
        <PropGrid columns={2}>
          <FormField
            label={t("settings.themeLabel")}
            description={t("settings.themeHint")}
            optionsHelp={THEME_OPTIONS.map(({ id }) => ({
              label: t(`theme.${id}`),
              description: t(`settings.themeHelp.${id}`),
            }))}
          >
            <Segmented
              aria-label={t("settings.themeLabel")}
              value={theme}
              onValueChange={(next) => {
                setTheme(next)
                savePreferences.mutate({ theme: next })
              }}
              options={THEME_OPTIONS.map(({ id, icon }) => ({ value: id, label: t(`theme.${id}`), icon }))}
            />
          </FormField>
          <FormField
            label={t("settings.seasonLabel")}
            description={
              resolvedSeason
                ? t("settings.seasonHintActive", { season: t(`settings.season.${resolvedSeason}`) })
                : t("settings.seasonHintOff")
            }
            optionsHelp={SEASON_OPTIONS.map(({ id }) => ({
              label: t(`settings.season.${id}`),
              description: t(`settings.seasonHelp.${id}`),
            }))}
          >
            <Segmented
              iconOnly
              aria-label={t("settings.seasonLabel")}
              value={seasonSkin}
              onValueChange={(next: SeasonSkinPreference) => {
                setSeasonSkin(next)
                savePreferences.mutate({ seasonSkin: next })
              }}
              options={SEASON_OPTIONS.map(({ id, icon }) => ({
                value: id,
                label: t(`settings.season.${id}`),
                icon,
              }))}
            />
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
              <Segmented
                aria-label={t("settings.seasonHemisphereLabel")}
                value={seasonHemisphere}
                onValueChange={(next: SeasonHemisphere) => {
                  setSeasonHemisphere(next)
                  savePreferences.mutate({ seasonHemisphere: next })
                }}
                options={(["north", "south"] as const).map((id) => ({
                  value: id,
                  label: t(`settings.seasonHemisphere.${id}`),
                }))}
              />
            </FormField>
          ) : null}
        </PropGrid>
      </Section>

      <Section
        title={t("settings.localeSection")}
        actions={
          <Button size="sm" variant="ghost" render={<Link href={`/${lng}/cookies`} />} title={t("settings.cookiesHint")}>
            <IconCookie size={16} />
            {t("settings.cookiesOpen")}
          </Button>
        }
      >
        <PropGrid columns={2}>
          <FormField
            label={t("settings.languageLabel")}
            description={t("settings.languageHint")}
            optionsHelp={APP_LOCALE_OPTIONS.map(({ code, label }) => ({
              label,
              description: t(`settings.languageHelp.${code}`),
            }))}
          >
            <Segmented
              aria-label={t("settings.languageLabel")}
              value={activeLocale}
              onValueChange={switchLocale}
              options={APP_LOCALE_OPTIONS.map(({ code, label, region }) => ({
                value: code,
                label,
                icon: <CountryFlag code={region} circle size={16} />,
              }))}
            />
          </FormField>
          <FormField label={t("settings.timezoneLabel")} description={t("settings.timezoneHint")}>
            <div className="settings-inline">
              <Combobox
                strict
                value={timezone}
                onValueChange={pickTimezone}
                options={zones}
                placeholder="UTC"
                aria-label={t("settings.timezoneLabel")}
              />
              <IconButton
                type="button"
                variant="ghost"
                aria-label={t("settings.timezoneDetect")}
                title={t("settings.timezoneDetect")}
                onClick={() => pickTimezone(detectDeviceTimezone())}
              >
                <IconCurrentLocation size={18} />
              </IconButton>
            </div>
          </FormField>
        </PropGrid>
      </Section>

      <ApiKeysSection
        t={t}
        activeKeys={activeKeys}
        keysOpen={keysOpen}
        setKeysOpen={setKeysOpen}
        openCreateKey={openCreateKey}
        createdKey={createdKey}
        copyCreatedKey={copyCreatedKey}
        setCreatedKey={setCreatedKey}
        keys={keys}
        keyRows={keyRows}
        guildNameById={guildNameById}
        lng={lng}
        regenerateKey={regenerateKey}
        confirmKeyAction={confirmKeyAction}
        revokeKey={revokeKey}
      />

      <ApiKeyDialog
        keyOpen={keyOpen}
        setKeyOpen={setKeyOpen}
        t={t}
        keyName={keyName}
        setKeyName={setKeyName}
        adminGuilds={adminGuilds}
        keyGuildId={keyGuildId}
        setKeyGuildId={setKeyGuildId}
        setKeyAllTournaments={setKeyAllTournaments}
        setKeyTournamentIds={setKeyTournamentIds}
        keyAllTournaments={keyAllTournaments}
        guildTournaments={guildTournaments}
        keyTournamentIds={keyTournamentIds}
        toggleTournament={toggleTournament}
        keyAccessMode={keyAccessMode}
        setKeyAccessMode={setKeyAccessMode}
        createKey={createKey}
      />
    </Stack>
  )
}
