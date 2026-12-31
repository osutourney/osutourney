"use client"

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
} from "@osutourney/ui"
import {
  IconBrandDiscord,
  IconCookie,
  IconCurrentLocation,
  IconExternalLink,
  IconRefresh,
  IconUserCircle,
} from "@tabler/icons-react"
import type { SeasonHemisphere, SeasonSkinPreference } from "@osutourney/contracts/seasonal-skin"
import Link from "next/link"
import { FormField } from "@/components/form-field"
import { APP_LOCALE_OPTIONS } from "@/lib/app-locales"
import { CountryFlag } from "@/components/country-flag"
import { detectDeviceTimezone } from "@/lib/tournament-timezone"
import { AccountRow } from "@/features/settings/account-row"
import { THEME_OPTIONS, SEASON_OPTIONS } from "@/features/settings/settings-options"
import { ApiKeysSection } from "@/features/settings/api-keys-section"
import { FeedbackSettings } from "@/features/settings/feedback-settings"
import { ApiKeyDialog } from "@/features/settings/api-key-dialog"
import type { AccountSettingsPageModel } from "@/features/settings/use-account-settings-page"

export function AccountSettingsView({ model }: { model: AccountSettingsPageModel }) {
  const {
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
  } = model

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

      <FeedbackSettings />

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
        lng={lng}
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
