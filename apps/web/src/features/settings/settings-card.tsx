"use client"

import { Button, FieldHint, PropGrid, type PropGridColumns, SaveBar, Section, Switch, Toolbar } from "@osutourney/ui"
import type { ReactNode } from "react"
import { LevelTag } from "@/components/level-tag"
import type { FeatureLevel } from "@/lib/feature-level"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/**
 * Settings block (kit `Section`): uppercase title, description in the "?" and an optional chip.
 * Without a title it is a plain surface. Advanced blocks pass `collapsible` and start closed.
 */
export function SettingsCard({
  title,
  description,
  badge,
  level,
  actions,
  collapsible,
  defaultOpen,
  tone,
  children,
}: {
  title?: string
  description?: ReactNode
  badge?: ReactNode
  /** Shows whether the block is required, optional or advanced. */
  level?: FeatureLevel
  actions?: ReactNode
  collapsible?: boolean
  defaultOpen?: boolean
  tone?: "default" | "danger"
  children: ReactNode
}) {
  if (!title) {
    return (
      <div className="section">
        <div className="section__body">{children}</div>
      </div>
    )
  }
  return (
    <Section
      title={title}
      hint={description}
      badge={badge || level ? <>{level ? <LevelTag level={level} /> : null}{badge}</> : undefined}
      actions={actions}
      collapsible={collapsible}
      defaultOpen={defaultOpen}
      tone={tone}
    >
      {children}
    </Section>
  )
}

/** Compact property grid used by every settings block (kit `PropGrid`). */
export function SettingsGrid({ children, columns = 2 }: { children: ReactNode; columns?: PropGridColumns }) {
  return <PropGrid columns={columns}>{children}</PropGrid>
}

/** `Save` + `Clear` buttons for blocks that still save on their own (dialogs, wizard). */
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

/** One save bar per settings screen; it only appears while something changed. */
export function SettingsSaveBar({
  dirty,
  saving,
  disabled,
  onSave,
  onDiscard,
}: {
  dirty: boolean
  saving?: boolean
  disabled?: boolean
  onSave: () => void
  onDiscard: () => void
}) {
  const { t } = useSiteI18n()
  return (
    <SaveBar
      dirty={dirty}
      saving={saving}
      disabled={disabled}
      onSave={onSave}
      onDiscard={onDiscard}
      labels={{
        message: t("dashboard:common.unsavedChanges"),
        save: t("dashboard:common.save"),
        discard: t("dashboard:common.discard"),
      }}
    />
  )
}

/** Label + "?" on the left, control on the right: one line per toggle. */
export function SettingsSwitchRow({
  title,
  description,
  control,
}: {
  title: string
  description?: ReactNode
  control: ReactNode
}) {
  return (
    <div className="prop-switch">
      <div className="prop-field__head">
        <span className="prop-switch__label">{title}</span>
        <FieldHint label={title}>{description}</FieldHint>
      </div>
      {control}
    </div>
  )
}

/** Same as `SettingsSwitchRow` with the switch built in. */
export function SettingsToggle({
  title,
  description,
  checked,
  onCheckedChange,
  disabled,
}: {
  title: string
  description?: ReactNode
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <SettingsSwitchRow
      title={title}
      description={description}
      control={
        <Switch
          checked={checked}
          disabled={disabled}
          onCheckedChange={(next) => onCheckedChange(Boolean(next))}
          aria-label={title}
        />
      }
    />
  )
}

/** Stable comparison for "has this draft changed?" (drafts are plain JSON values). */
export function sameDraft(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}
