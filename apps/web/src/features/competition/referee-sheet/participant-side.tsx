import { mpCommands } from '@osutourney/contracts/referee-helpers';
import { Avatar, AvatarFallback, AvatarImage, Badge, Button, CountryFlag, Text, Toolbar } from '@osutourney/ui';
import { CopyActionButton } from '@/components/copy-action-button';
import { rowUserAvatar, rowUserCountry, rowUserDisplayName, rowUserRank } from '@/components/entity-row-fields';
import { useSiteI18n } from '@/features/i18n/use-site-i18n';
import { osuNameOf } from './sheet-model';

export function ParticipantSide({
  teamLabel,
  sideLabel,
  rows,
  captainUserId,
  inviteTeamText,
  onRemove,
  removing = false,
}: {
  teamLabel: string
  sideLabel: string
  rows: Record<string, unknown>[]
  captainUserId: string
  inviteTeamText: string
  onRemove?: () => void
  removing?: boolean
}) {
  const { t } = useSiteI18n()
  return (
    <div className="referee-participants">
      <div className="referee-participants__head">
        <Text style={{ fontWeight: 600 }}>
          {teamLabel}
          {sideLabel ? (
            <span className="referee-participants__side"> · {sideLabel}</span>
          ) : null}
        </Text>
        <Toolbar className="referee-participants__actions">
          {inviteTeamText ? (
            <CopyActionButton
              text={inviteTeamText}
              label={t("dashboard:referee.inviteTeam")}
              title={t("dashboard:referee.inviteTeam")}
            />
          ) : null}
          {onRemove ? (
            <Button
              size="sm"
              variant="ghost"
              loading={removing}
              onClick={onRemove}
            >
              {t("dashboard:lobby.removeTeam")}
            </Button>
          ) : null}
        </Toolbar>
      </div>
      {rows.length === 0 ? (
        <Text muted>—</Text>
      ) : (
        <ul className="referee-participants__list">
          {rows.map((row) => {
            const name = osuNameOf(row) || rowUserDisplayName(row)
            const avatar = rowUserAvatar(row)
            const country = rowUserCountry(row)
            const rank = rowUserRank(row)
            const userId = String(row.user_id ?? row.userId ?? "")
            const isCaptain = Boolean(captainUserId) && userId === captainUserId
            const inviteName = osuNameOf(row)
            return (
              <li key={String(row.id ?? (userId || name))} className="referee-participants__row">
                <div className="referee-participants__main">
                  <div className="referee-participants__left">
                    <div className="referee-participants__identity">
                      <Avatar className="referee-participants__avatar">
                        {avatar ? <AvatarImage src={avatar} alt="" /> : null}
                        <AvatarFallback>{name.slice(0, 2).toUpperCase() || "?"}</AvatarFallback>
                      </Avatar>
                      <div className="referee-participants__meta">
                        <div className="referee-participants__name-row">
                          {country ? <CountryFlag code={country} name={country} /> : null}
                          <span className="referee-participants__name">{name || "—"}</span>
                        </div>
                        {rank ? (
                          <Text muted className="referee-participants__rank">
                            #{rank}
                          </Text>
                        ) : null}
                      </div>
                    </div>
                    {inviteName ? (
                      <div className="referee-participants__row-actions">
                        <CopyActionButton
                          text={mpCommands.invite(inviteName)}
                          label={t("dashboard:referee.invite")}
                          title={t("dashboard:referee.invitePlayer", { name: inviteName })}
                          size="sm"
                        />
                      </div>
                    ) : null}
                  </div>
                  {isCaptain ? (
                    <div className="referee-participants__status">
                      <Badge variant="outline" className="status-chip__info">
                        {t("dashboard:referee.captain")}
                      </Badge>
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
