"use client"

import { Badge, Text } from "@osutourney/ui"
import { IconRobot, IconStar, IconX } from "@tabler/icons-react"
import { IconAction } from "@/components/icon-action"
import { OsuUserChip } from "@/components/osu-user-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./lobby-staff-people.css"

export type LobbyStaffPerson = {
  name: string
  avatarUrl: string | null
  osuId: string | null
  osuUsername: string | null
  osuAvatarUrl: string | null
  discordId: string | null
  discordUsername: string | null
  discordAvatarUrl: string | null
}

/**
 * People of one lobby role: the first one is the main person, the rest are substitutes.
 * `bot` adds the system referee the Autoreferee acts as.
 */
export function LobbyStaffPeople({
  ids,
  staffByUserId,
  substitutes,
  bot,
  disabled,
  conflicts,
  onRemove,
  onMakeMain,
}: {
  ids: string[]
  staffByUserId: Map<string, LobbyStaffPerson>
  /** Casters work together: none of them is a substitute. */
  substitutes: boolean
  bot?: boolean
  disabled?: boolean
  /** Per person, the other matches they are assigned to at that time. */
  conflicts?: Map<string, string[]>
  onRemove?: (userId: string) => void
  onMakeMain?: (userId: string) => void
}) {
  const { t } = useSiteI18n()
  return (
    <ul className="lobby-staff-people">
      {bot ? (
        <li className="lobby-staff-people__row">
          <span className="lobby-staff-people__bot">
            <IconRobot size={16} aria-hidden />
            <Text>{t("dashboard:matches.botReferee")}</Text>
          </span>
          <Badge variant="secondary">{t("dashboard:matches.bot")}</Badge>
        </li>
      ) : null}
      {ids.map((id, index) => {
        const person = staffByUserId.get(id)
        const name = person?.name ?? id
        // With the bot refereeing, every person is a backup.
        const backup = substitutes && (index > 0 || Boolean(bot))
        return (
          <li key={id} className="lobby-staff-people__row">
            <OsuUserChip
              name={name}
              osuId={person?.osuId}
              osuName={person?.osuUsername}
              osuAvatar={person?.osuAvatarUrl ?? person?.avatarUrl}
              discordId={person?.discordId}
              discordName={person?.discordUsername}
              discordIdentifier={person?.discordUsername}
              discordAvatar={person?.discordAvatarUrl ?? person?.avatarUrl}
            />
            {backup ? <Badge variant="outline">{t("dashboard:matches.substitute")}</Badge> : null}
            {conflicts?.has(id) ? (
              <Badge variant="destructive">
                {t("dashboard:matches.conflict", { matches: conflicts.get(id)!.join(", ") })}
              </Badge>
            ) : null}
            <span className="lobby-staff-people__actions">
              {onMakeMain && substitutes && index > 0 ? (
                <IconAction
                  label={t("dashboard:matches.makeMain", { name })}
                  disabled={disabled}
                  onClick={() => onMakeMain(id)}
                >
                  <IconStar size={14} />
                </IconAction>
              ) : null}
              {onRemove ? (
                <IconAction
                  label={t("dashboard:matches.removeStaff", { name })}
                  disabled={disabled}
                  onClick={() => onRemove(id)}
                >
                  <IconX size={14} />
                </IconAction>
              ) : null}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
