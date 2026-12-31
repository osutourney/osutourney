"use client"

import {
  NumberStepper,
  PropGrid,
  PropSwitch,
  Segmented,
  Text,
} from "@osutourney/ui"
import { IconBolt, IconCalendarTime } from "@tabler/icons-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { DateTimeField, DateTimeRangeField } from "@/components/datetime-range-field"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { patchEdition } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings } from "@/lib/edition-config"
import { suggestedSchedule } from "@/lib/suggested-schedule"
import { todayKey } from "@/lib/availability-grid"
import { asRecord } from "@/lib/format-record"
import { fromTimezoneInputValue, resolveTournamentTimezone, toTimezoneInputValue } from "@/lib/tournament-timezone"
import { type FormStepProps, type Row, StepForm } from "./wizard-config-steps"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

/** Step 4: Schedule, dates, pace, and optional seed bypass. */
export function ScheduleStep({
  edition,
  tournament,
  editionId,
  onSaved,
  onStateChange,
}: FormStepProps & {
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
  const minDate = todayKey()

  const [registration, setRegistration] = useState({ start: "", end: "" })
  const [screening, setScreening] = useState({ start: "", end: "" })
  const [startsAt, setStartsAt] = useState("")
  const [suggesting, setSuggesting] = useState(false)
  const [pace, setPace] = useState<"scheduled" | "live">("scheduled")
  const [bypassEnabled, setBypassEnabled] = useState(false)
  const [seedFrom, setSeedFrom] = useState("1")
  const [seedTo, setSeedTo] = useState("8")

  useEffect(() => {
    const toInput = (value: unknown) =>
      toTimezoneInputValue(
        typeof value === "string" || value instanceof Date ? value : value == null ? null : String(value),
        clockTz,
      )
    const options = parsed.scheduleOptions
    const structure = readStoredEditionSettings(editionSettings).structure ?? {}
    const bypass = asRecord(structure.groupBypass) ?? {}
    const opens = edition.registrationOpensAt ?? edition.registration_opens_at
    const closes = edition.registrationClosesAt ?? edition.registration_closes_at
    const starts = edition.startsAt ?? edition.starts_at
    // Nothing chosen yet: start from dates that work; they are only saved with the step.
    const untouched = !opens && !closes && !starts
    const suggested = suggestedSchedule()
    setSuggesting(untouched)
    setRegistration({
      start: toInput(untouched ? suggested.opens : opens),
      end: toInput(untouched ? suggested.closes : closes),
    })
    setScreening({
      start: toInput(options.screeningStartsAt),
      end: toInput(options.screeningEndsAt),
    })
    setStartsAt(toInput(untouched ? suggested.starts : starts))
    setPace(structure.pace === "live" ? "live" : "scheduled")
    setBypassEnabled(bypass.enabled === true)
    setSeedFrom(String(typeof bypass.seedFrom === "number" ? bypass.seedFrom : 1))
    setSeedTo(String(typeof bypass.seedTo === "number" ? bypass.seedTo : 8))
  }, [edition, editionSettings, parsed, clockTz])

  const save = useMutation({
    mutationFn: () =>
      patchEdition(editionId, {
        registrationOpensAt: fromTimezoneInputValue(registration.start, clockTz),
        registrationClosesAt: fromTimezoneInputValue(registration.end, clockTz),
        startsAt: fromTimezoneInputValue(startsAt, clockTz),
        settings: {
          ...patchedEditionSettings(editionSettings, {}),
          structure: {
            ...readStoredEditionSettings(editionSettings).structure,
            pace,
            groupBypass: bypassEnabled
              ? {
                  enabled: true,
                  seedFrom: Math.max(1, Number(seedFrom) || 1),
                  seedTo: Math.max(1, Number(seedTo) || 1),
                }
              : { enabled: false },
          },
          scheduleOptions: {
            ...parsed.scheduleOptions,
            screeningStartsAt: fromTimezoneInputValue(screening.start, clockTz),
            screeningEndsAt: fromTimezoneInputValue(screening.end, clockTz),
          },
        },
      }),
    onSuccess: () => {
      notify.success(t("dashboard:edition.scheduleSaved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      onSaved()
    },
    onError: (error) => notify.error(error),
  })

  const rangeLabels = {
    start: t("dashboard:edition.rangeFrom"),
    end: t("dashboard:edition.rangeTo"),
    empty: t("dashboard:edition.dateNotSet"),
  }

  return (
    <StepForm
      saving={save.isPending}
      canSubmit={Boolean(registration.start && registration.end && startsAt)}
      onSubmit={() => save.mutate()}
      onStateChange={onStateChange}
    >
      {suggesting ? <Text muted>{t("dashboard:level.suggestedDates")}</Text> : null}
      <PropGrid columns={2}>
        <DateTimeRangeField
          label={t("dashboard:edition.registration")}
          start={registration.start}
          end={registration.end}
          onChange={setRegistration}
          labels={rangeLabels}
          min={minDate}
        />
        <DateTimeRangeField
          label={t("dashboard:edition.screening")}
          start={screening.start}
          end={screening.end}
          onChange={setScreening}
          labels={rangeLabels}
          min={minDate}
        />
        <DateTimeField
          label={t("dashboard:edition.startsAt")}
          value={startsAt}
          onChange={setStartsAt}
          empty={rangeLabels.empty}
          min={minDate}
        />
        <FormField
          label={t("dashboard:structure.pace")}
          optionsHelp={[
            { label: t("dashboard:structure.paceScheduled"), description: t("dashboard:structure.paceScheduledHint") },
            { label: t("dashboard:structure.paceLive"), description: t("dashboard:structure.paceLiveHint") },
          ]}
        >
          <Segmented
            block
            aria-label={t("dashboard:structure.pace")}
            value={pace}
            onValueChange={setPace}
            options={[
              { value: "scheduled", label: t("dashboard:structure.paceScheduled"), icon: <IconCalendarTime size={16} /> },
              { value: "live", label: t("dashboard:structure.paceLive"), icon: <IconBolt size={16} /> },
            ]}
          />
        </FormField>
        <PropSwitch
          span="full"
          label={t("dashboard:structure.groupBypassEnabled")}
          hint={t("dashboard:structure.groupBypassHint")}
          checked={bypassEnabled}
          onCheckedChange={setBypassEnabled}
        />
      </PropGrid>
      {bypassEnabled ? (
        <PropGrid columns={2}>
          <FormField label={t("dashboard:structure.seedFrom")}>
            <NumberStepper min={1} aria-label={t("dashboard:structure.seedFrom")} value={seedFrom} onChange={setSeedFrom} />
          </FormField>
          <FormField label={t("dashboard:structure.seedTo")}>
            <NumberStepper min={1} aria-label={t("dashboard:structure.seedTo")} value={seedTo} onChange={setSeedTo} />
          </FormField>
        </PropGrid>
      ) : null}
    </StepForm>
  )
}
