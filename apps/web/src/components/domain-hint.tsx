"use client"

import { Panel, Stack, Text } from "@osutourney/ui"
import type { ReactNode } from "react"

/** Lightweight in-page orientation; full welcome tutorial lives in DashboardShell. */
export function DomainHint({
  title,
  children,
  steps,
}: {
  title: string
  children?: ReactNode
  steps?: string[]
}) {
  return (
    <Panel variant="muted" tight className="domain-hint">
      <Stack spacing="tight">
        <Text style={{ fontWeight: 600 }}>{title}</Text>
        {children ? <Text muted>{children}</Text> : null}
        {steps?.length ? (
          <ol className="domain-hint__steps">
            {steps.map((step) => (
              <li key={step}>
                <Text muted>{step}</Text>
              </li>
            ))}
          </ol>
        ) : null}
      </Stack>
    </Panel>
  )
}
