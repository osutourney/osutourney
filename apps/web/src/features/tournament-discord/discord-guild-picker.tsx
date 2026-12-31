"use client"

import "@osutourney/i18n/dashboard"
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from "@osutourney/ui"
import { IconCheck, IconSelector } from "@tabler/icons-react"
import { useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./discord-guild-picker.css"

/** A server of the user, as `/discord/guilds/search` answers. */
export type DiscordGuildOption = {
  id: string
  name: string
  icon_url?: string | null
  owner?: boolean
  is_admin?: boolean
  is_staff?: boolean
  staff_pending?: boolean
  bot_in_guild?: boolean
}

/** Above this many servers the list gets a search box. */
const SEARCH_FROM = 7

function roleKey(guild: DiscordGuildOption) {
  if (guild.owner) return "owner"
  if (guild.is_admin) return "admin"
  if (guild.is_staff) return "staff"
  return "staffPending"
}

export function DiscordGuildIcon({ name, url }: { name: string; url?: string | null }) {
  if (url) return <img className="guild-icon" src={url} alt="" />
  return <span className="guild-icon" aria-hidden>{name.trim().charAt(0).toUpperCase() || "?"}</span>
}

/** Picks a Discord server from a window that shows its icon, name and the user's role. */
export function DiscordGuildPicker({
  lng,
  guilds,
  value,
  loading,
  disabled,
  onSelect,
}: {
  lng: string
  guilds: DiscordGuildOption[]
  value: string
  loading?: boolean
  disabled?: boolean
  onSelect: (guildId: string) => void
}) {
  const { t } = useSiteI18n(lng)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const selected = guilds.find((guild) => guild.id === value)
  const needle = search.trim().toLowerCase()
  const shown = needle ? guilds.filter((guild) => guild.name.toLowerCase().includes(needle)) : guilds

  return (
    <>
      <Button type="button" variant="outline" className="guild-picker__trigger" loading={loading} disabled={disabled} onClick={() => setOpen(true)}>
        {selected ? <DiscordGuildIcon name={selected.name} url={selected.icon_url} /> : null}
        <span className="guild-picker__value">{selected?.name ?? t("dashboard:discordPicker.choose")}</span>
        <IconSelector aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:discordPicker.title")}</DialogTitle>
            <DialogDescription>{t("dashboard:discordPicker.hint")}</DialogDescription>
          </DialogHeader>
          {guilds.length >= SEARCH_FROM ? (
            <Input
              value={search}
              aria-label={t("dashboard:discordPicker.search")}
              placeholder={t("dashboard:discordPicker.search")}
              onChange={(event) => setSearch(event.target.value)}
            />
          ) : null}
          {shown.length ? (
            <ul className="guild-picker__list">
              {shown.map((guild) => (
                <li key={guild.id}>
                  <button
                    type="button"
                    className="guild-picker__row"
                    aria-pressed={guild.id === value}
                    // Only who runs the server may link it.
                    disabled={!guild.is_admin}
                    onClick={() => {
                      setOpen(false)
                      if (guild.id !== value) onSelect(guild.id)
                    }}
                  >
                    <DiscordGuildIcon name={guild.name} url={guild.icon_url} />
                    <span className="guild-picker__text">
                      <span className="guild-picker__name">{guild.name}</span>
                      <span className="guild-picker__meta">
                        {t(guild.bot_in_guild ? "dashboard:discordPicker.botIn" : "dashboard:discordPicker.botOut")}
                      </span>
                    </span>
                    <Badge variant="outline">{t(`dashboard:discordPicker.role.${roleKey(guild)}`)}</Badge>
                    {guild.id === value ? <IconCheck aria-hidden /> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="guild-picker__meta">{t("dashboard:discordPicker.empty")}</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
