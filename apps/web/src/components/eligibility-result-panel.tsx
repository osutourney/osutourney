"use client"

import { Panel, Stack, Text } from "@osutourney/ui"
import { RecordDetail } from "@/components/record-detail"
import { asRecord, formatCell } from "@/lib/format-record"

export function EligibilityRulesPanel({ rules }: { rules: unknown }) {
  const record = asRecord(rules)
  if (!record) {
    return (
      <Panel variant="muted" tight>
        <Panel.Body>
          <Text muted>Select a policy to view rules.</Text>
        </Panel.Body>
      </Panel>
    )
  }

  return (
    <RecordDetail
      title="Policy rules"
      data={record}
      fields={["minRank", "maxRank", "onFail", "enabled"]}
    />
  )
}

export function EligibilityEvalPanel({ result }: { result: unknown }) {
  const record = asRecord(result)
  if (!record) {
    return (
      <Panel variant="muted" tight>
        <Panel.Body>
          <Text muted>Run evaluate to see pass/fail details.</Text>
        </Panel.Body>
      </Panel>
    )
  }

  const eligible = record.eligible ?? record.passed ?? record.ok
  const reasons = Array.isArray(record.reasons)
    ? (record.reasons as unknown[]).map((r) => formatCell(r))
    : []

  return (
    <Stack spacing="loose">
      <RecordDetail
        title="Evaluation"
        data={record}
        fields={[
          "eligible",
          "passed",
          "player_id",
          "playerId",
          "policy_id",
          "policyId",
          "status",
        ]}
      />
      {eligible != null ? (
        <Text style={{ fontWeight: 600 }}>
          Result: {eligible === true || eligible === "true" ? "Eligible" : "Ineligible"}
        </Text>
      ) : null}
      {reasons.length ? (
        <ul className="record-detail__reasons">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}
    </Stack>
  )
}