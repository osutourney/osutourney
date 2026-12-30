"use client"

import { useRuleImpact } from "@/components/use-rule-impact"
import { normalizeTeamFormationMode } from "@osutourney/contracts/dashboard"
import {
  Combobox,
  Input,
  NumberStepper,
  PropGrid,
} from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { patchEdition, patchTournament } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings, readTournamentSettings } from "@/lib/edition-config"
import { GamemodeField, TeamFormationField, WinConditionField } from "@/features/settings/edition-fields"
import { asRecord } from "@/lib/format-record"
import { detectDeviceTimezone, listIanaTimezones } from "@/lib/tournament-timezone"
import { type FormStepProps, type Row, StepForm } from "./wizard-config-steps"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { patchedTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"

/** Step 2: edition identity, team sizing and time zone. */
export function FormatStep({
  edition,
  tournament,
  editionId,
  tournamentId,
  onSaved,
  onStateChange,
}: FormStepProps & {
  edition: Row
  tournament: Row
  editionId: string
  tournamentId: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const rules = useRuleImpact(editionId)
  const editionSettings = readStoredEditionSettings(edition.settings)
  const tournamentSettings = useMemo(() => readTournamentSettings(tournament.settings), [tournament.settings])
  const parsedEdition = useMemo(() => readEditionSettings(edition.settings), [edition.settings])
  const timezones = useMemo(() => listIanaTimezones(), [])

  const [name, setName] = useState("")
  const [shortName, setShortName] = useState("")
  const [gamemode, setGamemode] = useState("osu")
  const [winCondition, setWinCondition] = useState("score_v2")
  const [teamSize, setTeamSize] = useState("4")
  const [teamRoster, setTeamRoster] = useState("8")
  const [teamRosterMin, setTeamRosterMin] = useState("0")
  const [teamFormationMode, setTeamFormationMode] = useState("players")
  const [timezone, setTimezone] = useState("UTC")

  useEffect(() => {
    setName(String(edition.name ?? ""))
    setShortName(String(edition.shortName ?? edition.short_name ?? ""))
    setGamemode(String(edition.gamemode ?? "osu"))
    setWinCondition(String(edition.winCondition ?? edition.win_condition ?? "score_v2"))
    setTeamSize(String(edition.teamSize ?? edition.team_size ?? "4"))
    setTeamRoster(String(edition.teamRoster ?? edition.team_roster ?? "8"))
    setTeamRosterMin(String(edition.teamRosterMin ?? edition.team_roster_min ?? "0"))
    setTeamFormationMode(normalizeTeamFormationMode(edition.teamFormationMode ?? edition.team_formation_mode))
    setTimezone(parsedEdition.timezone ?? tournamentSettings.timezone ?? detectDeviceTimezone())
  }, [edition, parsedEdition.timezone, tournamentSettings.timezone])

  const save = useMutation({
    mutationFn: async () => {
      const nextTeamSize = Math.max(1, Number(teamSize) || 1)
      const nextTeamRoster = Math.max(nextTeamSize, Number(teamRoster) || nextTeamSize)
      const banchoLabel =
        winCondition === "score_v2"
          ? "ScoreV2"
          : winCondition === "accuracy"
            ? "Accuracy"
            : winCondition === "combo"
              ? "Combo"
              : "Score"
      const matchRules = asRecord(editionSettings.match_rules) ?? {}
      const mp = asRecord(matchRules.mp) ?? {}
      const editionSettingsWithoutTz = patchedEditionSettings(edition.settings, {})
      delete editionSettingsWithoutTz.timezone
      const roster = { teamRoster: nextTeamRoster, teamRosterMin: Number(teamRosterMin) || null }
      if (!(await rules.confirmRuleChange(roster))) return false
      await patchEdition(editionId, {
        name: name.trim() || undefined,
        shortName: shortName.trim() || undefined,
        gamemode,
        winCondition,
        teamSize: nextTeamSize,
        ...roster,
        teamFormationMode,
        settings: {
          ...editionSettingsWithoutTz,
          match_rules: {
            ...matchRules,
            playersPerSide: nextTeamSize,
            mp: { ...mp, winCondition: banchoLabel },
          },
        },
      })
      if (tournamentId) {
        await patchTournament(tournamentId, {
          settings: patchedTournamentSettings(tournament.settings, { timezone }),
        })
      }
      return true
    },
    onSuccess: (saved) => {
      if (!saved) return
      notify.success(t("dashboard:edition.identitySaved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      if (tournamentId) void qc.invalidateQueries({ queryKey: ["dash-tournament", tournamentId] })
      onSaved()
    },
    onError: (error) => notify.error(error),
  })

  return (
    <StepForm saving={save.isPending} canSubmit={Boolean(name.trim())} onSubmit={() => save.mutate()} onStateChange={onStateChange}>
      <PropGrid columns={2}>
        <FormField label={t("dashboard:edition.editionName")} description={t("dashboard:edition.nameHint")}>
          <Input value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label={t("dashboard:edition.shortName")} description={t("dashboard:edition.shortNameHint")}>
          <Input value={shortName} onChange={(e) => setShortName(e.target.value)} placeholder="OT" />
        </FormField>
        <GamemodeField disabled={rules.locked} value={gamemode} onChange={setGamemode} />
        <WinConditionField value={winCondition} onChange={setWinCondition} />
      </PropGrid>
      <PropGrid columns={4}>
        <FormField label={t("dashboard:edition.teamSize")} description={t("dashboard:edition.teamSizeHint")}>
          <NumberStepper min={1} max={8} disabled={rules.locked} aria-label={t("dashboard:edition.teamSize")} value={teamSize} onChange={setTeamSize} />
        </FormField>
        <FormField label={t("dashboard:edition.teamRoster")} description={t("dashboard:edition.teamRosterHint")}>
          <NumberStepper min={1} max={32} aria-label={t("dashboard:edition.teamRoster")} value={teamRoster} onChange={setTeamRoster} />
        </FormField>
        <FormField label={t("dashboard:edition.teamRosterMin")} description={t("dashboard:edition.teamRosterMinHint")}>
          <NumberStepper min={0} max={32} aria-label={t("dashboard:edition.teamRosterMin")} value={teamRosterMin} onChange={setTeamRosterMin} />
        </FormField>
        <TeamFormationField disabled={rules.locked} className="prop-field--span-2" value={teamFormationMode} onChange={setTeamFormationMode} />
        <FormField
          className="prop-field--span-2"
          label={t("dashboard:settings.timezone")}
          description={t("dashboard:settings.timezoneHint")}
        >
          <Combobox
            value={timezone}
            onValueChange={(next) => next && setTimezone(next)}
            options={timezones.map((tz) => ({ value: tz, label: tz }))}
            placeholder="UTC"
            aria-label={t("dashboard:settings.timezone")}
          />
        </FormField>
      </PropGrid>
    </StepForm>
  )
}
