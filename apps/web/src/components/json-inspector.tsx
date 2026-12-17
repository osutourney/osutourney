"use client"

import { EmptyState, Panel, Text } from "@osutourney/ui"
import { JsonBlock } from "@/components/json-block"

/** Collapsible-ish raw payload panel for debug / advanced tabs. */
export function JsonInspector({
  title = "Raw",
  data,
  empty = "No data",
}: {
  title?: string
  data: unknown
  empty?: string
}) {
  if (data == null || (typeof data === "object" && !Array.isArray(data) && Object.keys(data as object).length === 0)) {
    return <EmptyState compact title={empty} />
  }
  if (Array.isArray(data) && data.length === 0) {
    return <EmptyState compact title={empty} />
  }

  return (
    <Panel>
      {title ? (
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{title}</Text>
        </Panel.Header>
      ) : null}
      <Panel.Body>
        <JsonBlock value={data} />
      </Panel.Body>
    </Panel>
  )
}
