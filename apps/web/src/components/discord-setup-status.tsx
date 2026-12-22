"use client"

import { Panel, Stack, Text } from "@osutourney/ui"
import { RecordDetail } from "@/components/record-detail"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { StatusChip } from "@/components/status-chip"
import type { EditionDiscordSetup } from "@/lib/discord-setup"

const STEPS = [
  { key: "draft", label: "dashboard:discordSetup.stepDraft" },
  { key: "saved", label: "dashboard:discordSetup.stepSaved" },
  { key: "applied", label: "dashboard:discordSetup.stepApplied" },
] as const

export function DiscordSetupStatus({ setup }: { setup: EditionDiscordSetup | null }) {
  const { t } = useSiteI18n()
  if (!setup) return null

  const status = String(setup.status ?? "draft")
  const stepIndex =
    status === "applied" || status === "needs_permissions" ? 2 : status === "saved" ? 1 : 0

  return (
    <Panel variant="glass" tight>
      <Panel.Header>
        <Stack row>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:discordSetup.statusTitle")}</Text>
          <StatusChip kind="generic" status={status} />
        </Stack>
      </Panel.Header>
      <Panel.Body>
        <ol className="discord-setup-status__steps">
          {STEPS.map((step, index) => (
            <li
              key={step.key}
              className={
                index < stepIndex
                  ? "discord-setup-status__step is-done"
                  : index === stepIndex
                    ? "discord-setup-status__step is-current"
                    : "discord-setup-status__step"
              }
            >
              <span className="discord-setup-status__index">{index + 1}</span>
              {t(step.label)}
            </li>
          ))}
        </ol>
        {setup.lastError ? (
          <RecordDetail
            data={{
              status,
              draftRevision: setup.draftRevision,
              lastError: setup.lastError,
            }}
          />
        ) : (
          <Text muted>
            {status === "applied"
              ? t("dashboard:discordSetup.synced")
              : t("dashboard:discordSetup.pendingHint")}
          </Text>
        )}
      </Panel.Body>
    </Panel>
  )
}