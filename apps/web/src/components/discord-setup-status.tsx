"use client"

import { Panel, Stack, Text } from "@osutourney/ui"
import { RecordDetail } from "@/components/record-detail"
import { StatusChip } from "@/components/status-chip"
import type { EditionDiscordSetup } from "@/lib/discord-setup"

const STEPS = [
  { key: "draft", label: "Configure roles & channels" },
  { key: "saved", label: "Save setup" },
  { key: "applied", label: "Apply to Discord" },
] as const

export function DiscordSetupStatus({ setup }: { setup: EditionDiscordSetup | null }) {
  if (!setup) return null

  const status = String(setup.status ?? "draft")
  const stepIndex =
    status === "applied" || status === "needs_permissions" ? 2 : status === "saved" ? 1 : 0

  return (
    <Panel variant="glass" tight>
      <Panel.Header>
        <Stack row>
          <Text style={{ fontWeight: 600 }}>Setup status</Text>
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
              {step.label}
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
              ? "Channels and roles are synced with Discord."
              : "Save your draft, then Apply to push changes to the server."}
          </Text>
        )}
      </Panel.Body>
    </Panel>
  )
}