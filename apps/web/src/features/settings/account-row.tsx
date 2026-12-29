import '@osutourney/i18n/dashboard';
import { Avatar, AvatarFallback, AvatarImage } from '@osutourney/ui';
import { type ReactNode } from 'react';
import '../../app/[lng]/settings/settings.css';

export type AccountMeta = { label: string; value: string }

/** One linked account: avatar, name and ids in one line; details stay in the tooltip. */
export function AccountRow({
  icon,
  service,
  avatar,
  initials,
  name,
  flag,
  meta,
  action,
}: {
  icon: ReactNode
  service: string
  avatar: string | null | undefined
  initials: string
  name: string
  flag?: ReactNode
  meta: AccountMeta[]
  action?: ReactNode
}) {
  return (
    <div className="user-settings__account">
      <span className="user-settings__account-service">
        {icon}
        {service}
      </span>
      <div className="user-settings__account-hero">
        <Avatar size="lg" className="user-settings__account-avatar">
          <AvatarImage src={avatar ?? undefined} alt="" />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <div className="user-settings__account-text">
          <p className="user-settings__account-name">
            {name}
            {flag}
          </p>
          <p className="user-settings__account-meta">
            {meta.map((item) => (
              <span key={item.label} title={item.label}>
                {item.label} <strong>{item.value}</strong>
              </span>
            ))}
          </p>
        </div>
        {action}
      </div>
    </div>
  )
}
