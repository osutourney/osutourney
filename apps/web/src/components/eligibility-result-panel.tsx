"use client"

import { Panel, Stack, Text } from "@osutourney/ui"
import { RecordDetail } from "@/components/record-detail"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord, formatCell } from "@/lib/format-record"

export function EligibilityRulesPanel({ rules }: { rules: unknown }) {
  const { t } = useSiteI18n()
  const record = asRecord(rules)
  if (!record) {
    return (
      <Panel variant="muted" tight>
        <Panel.Body>
          <Text muted>{t("dashboard:eligibility.selectPolicy")}</Text>
        </Panel.Body>
      </Panel>
    )
  }

  return (
    <RecordDetail
      title={t("dashboard:eligibility.policyRules")}
      data={record}
      fields={["minRank", "maxRank", "onFail", "enabled"]}
    />
  )
}

export function EligibilityEvalPanel({ result }: { result: unknown }) {
  const { t } = useSiteI18n()
  const record = asRecord(result)
  if (!record) {
    return (
      <Panel variant="muted" tight>
        <Panel.Body>
          <Text muted>{t("dashboard:eligibility.runEvaluate")}</Text>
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
        title={t("dashboard:eligibility.evaluation")}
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
          {eligible === true || eligible === "true"
            ? t("dashboard:eligibility.resultEligible")
            : t("dashboard:eligibility.resultIneligible")}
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