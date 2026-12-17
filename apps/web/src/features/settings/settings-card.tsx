"use client"

import { Badge, Button, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import type { ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Wireframe settings card: optional title + chip, optional description, then the body. */
export function SettingsCard({
  title,
  description,
  badge,
  children,
}: {
  title?: string
  description?: string
  badge?: string
  children: ReactNode
}) {
  return (
    <Panel>
      <Panel.Body>
        <Stack spacing="loose">
          {title || badge ? (
            <div className="settings-card__head">
              <div className="settings-card__title">
                {title ? <Text style={{ fontWeight: 600, fontSize: "1.05rem" }}>{title}</Text> : null}
                {description ? <Text muted>{description}</Text> : null}
              </div>
              {badge ? (
                <Badge variant="outline" className="status-chip__info">
                  {badge}
                </Badge>
              ) : null}
            </div>
          ) : null}
          {children}
        </Stack>
      </Panel.Body>
    </Panel>
  )
}

/** Two-column field grid used by every settings card (4 columns for dense timer grids). */
export function SettingsGrid({ children, columns = 2 }: { children: ReactNode; columns?: 1 | 2 | 4 }) {
  return <div className={`settings-grid settings-grid--${columns}`}>{children}</div>
}

/** `Save` + `Clear` footer shared by all settings cards. */
export function SettingsActions({
  onSave,
  onClear,
  saving,
  disabled,
  saveLabel,
  clearLabel,
  children,
}: {
  onSave: () => void
  onClear?: () => void
  saving?: boolean
  disabled?: boolean
  saveLabel?: string
  clearLabel?: string
  children?: ReactNode
}) {
  const { t } = useSiteI18n()
  return (
    <Toolbar>
      <Button loading={saving} disabled={disabled} onClick={onSave}>
        {saveLabel ?? t("dashboard:common.save")}
      </Button>
      {onClear ? (
        <Button variant="outline" disabled={disabled || saving} onClick={onClear}>
          {clearLabel ?? t("dashboard:common.clear")}
        </Button>
      ) : null}
      {children}
    </Toolbar>
  )
}

/** Title + description + switch row (Advanced tab, Free Mod toggle…). */
export function SettingsSwitchRow({
  title,
  description,
  control,
}: {
  title: string
  description?: string
  control: ReactNode
}) {
  return (
    <div className="settings-switch-row">
      <div className="settings-switch-row__text">
        <Text style={{ fontWeight: 600 }}>{title}</Text>
        {description ? <Text muted>{description}</Text> : null}
      </div>
      {control}
    </div>
  )
}
