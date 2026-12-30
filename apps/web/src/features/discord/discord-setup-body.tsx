"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { Button, Text, Toolbar } from "@osutourney/ui"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { type ReactNode } from "react"

export function DiscordSetupBody({
  draftReady,
  rolesValid,
  savePending,
  applyPending,
  onSave,
  onApply,
  children,
}: {
  draftReady: boolean
  rolesValid: boolean
  savePending: boolean
  applyPending: boolean
  onSave: () => void
  onApply: () => void
  children: ReactNode
}) {
  const { t } = useSiteI18n()
  return (
    <EditionPageChrome
      title={t("dashboard:discord.title")}
      crumb={t("dashboard:discord.title")}
      description={t("dashboard:discord.description")}
      actions={
        <Toolbar>
          <Button onClick={onSave} disabled={!draftReady || !rolesValid} loading={savePending}>
            {t("dashboard:common.save")}
          </Button>
          <Button
            variant="default"
            disabled={!rolesValid}
            loading={applyPending}
            onClick={onApply}
          >
            {t("dashboard:common.apply")}
          </Button>
          {!rolesValid ? <Text muted>{t("dashboard:discordSetup.fillRoles")}</Text> : null}
        </Toolbar>
      }
    >
      {children}
    </EditionPageChrome>
  )
}
