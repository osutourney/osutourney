"use client"

import {
  cn,
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
  Text,
} from "@osutourney/ui"
import {
  IconBrandDiscord,
  IconCheck,
  IconExternalLink,
  IconUser,
} from "@tabler/icons-react"
import Link from "next/link"
import { useState } from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { osuUserProfileUrl } from "@/lib/osu-links"

export type OsuUserChipProps = {
  name?: string | null
  osuId?: string | number | null
  osuName?: string | null
  osuAvatar?: string | null
  discordId?: string | null
  discordName?: string | null
  discordIdentifier?: string | null
  discordAvatar?: string | null
  playerHref?: string | null
  showAvatar?: boolean
  className?: string
}

const actionClassName = "osu-user-chip__action-class-name"
const actionIconClassName = "osu-user-chip__action-icon-class-name"

export function OsuUserChip({
  name,
  osuId,
  osuName,
  osuAvatar,
  discordName,
  discordIdentifier,
  discordAvatar,
  playerHref,
  showAvatar = true,
  className,
}: OsuUserChipProps) {
  const { t } = useSiteI18n()
  const [copiedDiscord, setCopiedDiscord] = useState(false)
  const display =
    osuName?.trim() ||
    name?.trim() ||
    discordName?.trim() ||
    discordIdentifier?.trim() ||
    t("dashboard:common.colPlayer")
  const osuUrl = osuUserProfileUrl(osuId)
  const discordUsername = discordIdentifier?.trim() || null
  const avatar = osuAvatar || discordAvatar

  async function copyDiscordUsername() {
    if (!discordUsername) return
    try {
      await navigator.clipboard.writeText(discordUsername)
      setCopiedDiscord(true)
      window.setTimeout(() => setCopiedDiscord(false), 1500)
    } catch {
      setCopiedDiscord(false)
    }
  }

  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "osu-user-chip__popover-trigger osu-user-chip__group-chip",
          className,
        )}
      >
        {showAvatar ? (
          <EntityThumb
            kind="avatar"
            src={avatar}
            name={display}
            className="osu-user-chip__entity-thumb"
          />
        ) : null}
        <span className="osu-user-chip__text">{display}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="osu-user-chip__popover-content">
        <PopoverHeader className="osu-user-chip__popover-header">
          <div className="osu-user-chip__box">
            <EntityThumb
              kind="avatar"
              src={avatar}
              name={display}
              className="osu-user-chip__entity-thumb-2"
            />
            <div style={{ minWidth: 0 }}>
              <PopoverTitle className="osu-user-chip__popover-title">{display}</PopoverTitle>
              <div className="osu-user-chip__detail-list">
                <Text muted className="kit-text--xs">
                  {t("dashboard:userChip.discord")}:{" "}
                  {discordIdentifier || discordName
                    ? `@${discordIdentifier || discordName}`
                    : "—"}
                </Text>
                <Text muted className="kit-text--xs">
                  {t("dashboard:userChip.osu")}:{" "}
                  {osuName?.trim() || (osuId != null ? `#${osuId}` : "—")}
                </Text>
              </div>
            </div>
          </div>
        </PopoverHeader>
        <div className="osu-user-chip__box-2">
          {osuUrl ? (
            <a
              href={osuUrl}
              target="_blank"
              rel="noreferrer"
              className={actionClassName}
            >
              <IconExternalLink className={actionIconClassName} />
              <span className="osu-user-chip__text-2">{t("dashboard:userChip.openOsu")}</span>
            </a>
          ) : null}
          {playerHref ? (
            <Link href={playerHref} className={actionClassName}>
              <IconUser className={actionIconClassName} />
              <span className="osu-user-chip__text-2">{t("dashboard:common.open")}</span>
            </Link>
          ) : null}
          {discordUsername ? (
            <button
              type="button"
              onClick={() => void copyDiscordUsername()}
              className={actionClassName}
            >
              {copiedDiscord ? (
                <IconCheck className="osu-user-chip__icon" />
              ) : (
                <IconBrandDiscord className={actionIconClassName} />
              )}
              <span className="osu-user-chip__text-2">
                {copiedDiscord
                  ? t("dashboard:userChip.copied")
                  : t("dashboard:userChip.copyDiscord")}
              </span>
            </button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}