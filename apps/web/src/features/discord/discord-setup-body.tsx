"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { Button, Text, Toolbar } from "@osutourney/ui"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { type ReactNode } from "react"
import { PremiumBadge, useRequireDonor } from "@/features/billing/donor-feature-gate"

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
  const requireDonor = useRequireDonor()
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
            onClick={() => requireDonor(onApply)}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
              {t("dashboard:common.apply")}
              <PremiumBadge />
            </span>
          </Button>
          {!rolesValid ? <Text muted>{t("dashboard:discordSetup.fillRoles")}</Text> : null}
        </Toolbar>
      }
    >
      {children}
    </EditionPageChrome>
  )
}
