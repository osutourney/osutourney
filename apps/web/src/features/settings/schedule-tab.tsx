"use client"

import { Input, Stack, Switch, Text } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { DateTimeField, DateTimeRangeField } from "@/components/datetime-range-field"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { ROUND_CODE_OPTIONS, roundCodeLabel, type RoundCode } from "@/features/competition/round-options"
import { patchEdition } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings } from "@/features/settings/config"
import { SettingsActions, SettingsCard, SettingsGrid, SettingsSwitchRow } from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import { todayKey } from "@/lib/availability-grid"
import { fromTimezoneInputValue, resolveTournamentTimezone, toTimezoneInputValue } from "@/lib/tournament-timezone"

/** Bracket stages a seed bypass can jump into (not qualifiers/groups). */
const BYPASS_ROUND_CODES = ROUND_CODE_OPTIONS.filter(
  (code) => code !== "qualifiers" && code !== "groups",
)

type Row = Record<string, unknown>
type Range = { start: string; end: string }
const EMPTY_RANGE: Range = { start: "", end: "" }

/** Settings → Schedule: registration, staff registration, screening and tournament start. */
export function ScheduleTab({
  edition,
  tournament,
  editionId,
}: {
  edition: Row
  tournament: Row
  editionId: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()

  const editionSettings = edition.settings
  const parsed = useMemo(() => readEditionSettings(editionSettings), [editionSettings])
  const clockTz = resolveTournamentTimezone(tournament.settings, editionSettings)
  const toInput = useCallback(
    (value: unknown) =>
      toTimezoneInputValue(
        typeof value === "string" || value instanceof Date ? value : value == null ? null : String(value),
        clockTz,
      ),
    [clockTz],
  )

  const [registration, setRegistration] = useState<Range>(EMPTY_RANGE)
  const [staffRegistration, setStaffRegistration] = useState<Range>(EMPTY_RANGE)
  const [screening, setScreening] = useState<Range>(EMPTY_RANGE)
  const [startsAt, setStartsAt] = useState("")
  const [autoScreening, setAutoScreening] = useState(false)
  const [roundDays, setRoundDays] = useState("7")
  const [pace, setPace] = useState<"scheduled" | "live">("scheduled")
  const [bypassEnabled, setBypassEnabled] = useState(false)
  const [seedFrom, setSeedFrom] = useState("1")
  const [seedTo, setSeedTo] = useState("4")
  const [targetRoundCode, setTargetRoundCode] = useState("qf")

  const reset = useCallback(() => {
    const options = parsed.scheduleOptions
    const structure = asRecord(asRecord(editionSettings)?.structure) ?? {}
    const bypass = asRecord(structure.groupBypass) ?? {}
    setRegistration({
      start: toInput(edition.registrationOpensAt ?? edition.registration_opens_at),
      end: toInput(edition.registrationClosesAt ?? edition.registration_closes_at),
    })
    setStaffRegistration({
      start: toInput(options.staffRegistrationStartsAt),
      end: toInput(options.staffRegistrationEndsAt),
    })
    setScreening({ start: toInput(options.screeningStartsAt), end: toInput(options.screeningEndsAt) })
    setStartsAt(toInput(edition.startsAt ?? edition.starts_at))
    setAutoScreening(options.autoScreeningEnabled)
    setRoundDays(String(options.defaultRoundDurationDays))
    setPace(structure.pace === "live" ? "live" : "scheduled")
    setBypassEnabled(bypass.enabled === true)
    setSeedFrom(String(typeof bypass.seedFrom === "number" ? bypass.seedFrom : 1))
    setSeedTo(String(typeof bypass.seedTo === "number" ? bypass.seedTo : 4))
    const target = typeof bypass.targetRoundCode === "string" ? bypass.targetRoundCode : "qf"
    setTargetRoundCode(BYPASS_ROUND_CODES.includes(target as (typeof BYPASS_ROUND_CODES)[number]) ? target : "qf")
  }, [edition, editionSettings, parsed, toInput])

  useEffect(reset, [reset])

  const save = useMutation({
    mutationFn: () =>
      patchEdition(editionId, {
        registrationOpensAt: fromTimezoneInputValue(registration.start, clockTz),
        registrationClosesAt: fromTimezoneInputValue(registration.end, clockTz),
        startsAt: fromTimezoneInputValue(startsAt, clockTz),
        settings: {
          ...(asRecord(editionSettings) ?? {}),
          structure: {
            ...(asRecord(asRecord(editionSettings)?.structure) ?? {}),
            pace,
            groupBypass: bypassEnabled
              ? {
                  enabled: true,
                  seedFrom: Math.max(1, Number(seedFrom) || 1),
                  seedTo: Math.max(1, Number(seedTo) || 1),
                  targetRoundCode,
                }
              : { enabled: false },
          },
          scheduleOptions: {
            staffRegistrationStartsAt: fromTimezoneInputValue(staffRegistration.start, clockTz),
            staffRegistrationEndsAt: fromTimezoneInputValue(staffRegistration.end, clockTz),
            screeningStartsAt: fromTimezoneInputValue(screening.start, clockTz),
            screeningEndsAt: fromTimezoneInputValue(screening.end, clockTz),
            autoScreeningEnabled: autoScreening,
            defaultRoundDurationDays: Number(roundDays) > 0 ? Number(roundDays) : 7,
          },
        },
      }),
    onSuccess: () => {
      notify.success(t("dashboard:edition.scheduleSaved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  const rangeLabels = {
    start: t("dashboard:edition.rangeFrom"),
    end: t("dashboard:edition.rangeTo"),
    empty: t("dashboard:edition.dateNotSet"),
  }
  const status = String(edition.status ?? "draft")
  const scheduleLocked = status === "completed" || status === "archived"
  const minDate = todayKey(clockTz)

  return (
    <Stack spacing="loose">
      <SettingsCard>
        <Text muted>
          {t("dashboard:edition.scheduleTimezoneNote")} ({clockTz})
        </Text>
        {scheduleLocked ? (
          <Text muted>{t("dashboard:edition.scheduleLocked")}</Text>
        ) : null}
        <SettingsGrid>
          <DateTimeRangeField
            label={t("dashboard:edition.registration")}
            start={registration.start}
            end={registration.end}
            onChange={setRegistration}
            labels={rangeLabels}
            disabled={scheduleLocked}
            min={minDate}
          />
          <DateTimeRangeField
            label={t("dashboard:edition.staffRegistration")}
            start={staffRegistration.start}
            end={staffRegistration.end}
            onChange={setStaffRegistration}
            labels={rangeLabels}
            disabled={scheduleLocked}
            min={minDate}
          />
          <DateTimeRangeField
            label={t("dashboard:edition.screening")}
            start={screening.start}
            end={screening.end}
            onChange={setScreening}
            labels={rangeLabels}
            disabled={scheduleLocked}
            min={minDate}
          />
          <DateTimeField
            label={t("dashboard:edition.startsAt")}
            value={startsAt}
            onChange={setStartsAt}
            empty={rangeLabels.empty}
            disabled={scheduleLocked}
            min={minDate}
          />
          <FormField
            label={t("dashboard:edition.defaultRoundDurationDays")}
            description={t("dashboard:edition.defaultRoundDurationDaysHint")}
          >
            <Input
              type="number"
              min={1}
              value={roundDays}
              disabled={scheduleLocked}
              onChange={(e) => setRoundDays(e.target.value)}
            />
          </FormField>
          <FormField
            label={t("dashboard:structure.pace")}
            description={
              pace === "live" ? t("dashboard:structure.paceLiveHint") : t("dashboard:structure.paceScheduledHint")
            }
            optionsHelp={[
              {
                label: t("dashboard:structure.paceScheduled"),
                description: t("dashboard:structure.paceScheduledHint"),
              },
              { label: t("dashboard:structure.paceLive"), description: t("dashboard:structure.paceLiveHint") },
            ]}
          >
            <EntitySelect
              value={pace}
              disabled={scheduleLocked}
              onValueChange={(next) => setPace(next === "live" ? "live" : "scheduled")}
              options={[
                { value: "scheduled", label: t("dashboard:structure.paceScheduled") },
                { value: "live", label: t("dashboard:structure.paceLive") },
              ]}
            />
          </FormField>
        </SettingsGrid>
        <SettingsSwitchRow
          title={t("dashboard:edition.autoScreeningEnabled")}
          description={t("dashboard:edition.autoScreeningHint")}
          control={
            <Switch
              checked={autoScreening}
              disabled={scheduleLocked}
              onCheckedChange={setAutoScreening}
              aria-label={t("dashboard:edition.autoScreeningEnabled")}
            />
          }
        />
        <SettingsSwitchRow
          title={t("dashboard:structure.groupBypassEnabled")}
          description={t("dashboard:structure.groupBypassHint")}
          control={
            <Switch
              checked={bypassEnabled}
              disabled={scheduleLocked}
              onCheckedChange={setBypassEnabled}
              aria-label={t("dashboard:structure.groupBypass")}
            />
          }
        />
        {bypassEnabled ? (
          <SettingsGrid>
            <FormField label={t("dashboard:structure.seedFrom")}>
              <Input
                type="number"
                min={1}
                value={seedFrom}
                disabled={scheduleLocked}
                onChange={(e) => setSeedFrom(e.target.value)}
              />
            </FormField>
            <FormField label={t("dashboard:structure.seedTo")}>
              <Input
                type="number"
                min={1}
                value={seedTo}
                disabled={scheduleLocked}
                onChange={(e) => setSeedTo(e.target.value)}
              />
            </FormField>
            <FormField
              label={t("dashboard:structure.targetRoundCode")}
              description={t("dashboard:structure.groupBypassTargetHint")}
            >
              <EntitySelect
                value={targetRoundCode}
                disabled={scheduleLocked}
                onValueChange={(next) => next && setTargetRoundCode(next)}
                options={BYPASS_ROUND_CODES.map((code) => ({
                  value: code,
                  label: roundCodeLabel(code as RoundCode),
                }))}
              />
            </FormField>
          </SettingsGrid>
        ) : null}
        {scheduleLocked ? null : (
          <SettingsActions saving={save.isPending} onSave={() => save.mutate()} onClear={reset} />
        )}
      </SettingsCard>
    </Stack>
  )
}
