"use client"

import { normalizeTeamFormationMode } from "@osutourney/contracts"
import { locales, localeNativeNames, type Locale } from "@osutourney/i18n"
import { Button, Combobox, Input, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { EditionStatusSelect } from "@/components/edition-status-select"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { deleteEdition, patchEdition, patchTournament } from "@/features/dashboard/api"
import { useTournamentLocale } from "@/features/i18n/tournament-locale"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readTournamentSettings } from "@/features/settings/config"
import { SettingsActions, SettingsCard, SettingsGrid } from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import { detectDeviceTimezone, listIanaTimezones } from "@/lib/tournament-timezone"

type Row = Record<string, unknown>

/** Settings → General: edition identity card, language / time zone card, status and danger zone. */
export function GeneralTab({
  edition,
  tournament,
  editionId,
  tournamentId,
  backHref,
}: {
  edition: Row
  tournament: Row
  editionId: string
  tournamentId: string
  backHref: string
}) {
  const { t } = useSiteI18n()
  const { setLocale } = useTournamentLocale()
  const notify = useNotify()
  const feedback = useFeedback()
  const router = useRouter()
  const qc = useQueryClient()

  const [name, setName] = useState("")
  const [shortName, setShortName] = useState("")
  const [gamemode, setGamemode] = useState("osu")
  const [winCondition, setWinCondition] = useState("score")
  const [teamSize, setTeamSize] = useState("4")
  const [teamRoster, setTeamRoster] = useState("8")
  const [teamFormationMode, setTeamFormationMode] = useState("players")
  const [teamIconPolicy, setTeamIconPolicy] = useState("either")
  const [language, setLanguage] = useState<Locale>("en")
  const [timezone, setTimezone] = useState("UTC")

  const tournamentSettings = useMemo(() => readTournamentSettings(tournament.settings), [tournament.settings])
  const editionSettings = asRecord(edition.settings) ?? {}

  const resetIdentity = useCallback(() => {
    setName(String(edition.name ?? ""))
    setShortName(String(edition.shortName ?? edition.short_name ?? ""))
    setGamemode(String(edition.gamemode ?? "osu"))
    setWinCondition(String(edition.winCondition ?? edition.win_condition ?? "score"))
    setTeamSize(String(edition.teamSize ?? edition.team_size ?? "4"))
    setTeamRoster(String(edition.teamRoster ?? edition.team_roster ?? "8"))
    setTeamFormationMode(normalizeTeamFormationMode(edition.teamFormationMode ?? edition.team_formation_mode))
    setTeamIconPolicy(String(asRecord(edition.settings)?.teamIconPolicy ?? "either"))
  }, [edition])
  const resetLocale = useCallback(() => {
    setLanguage(tournamentSettings.language)
    setTimezone(tournamentSettings.timezone)
  }, [tournamentSettings])

  useEffect(resetIdentity, [resetIdentity])
  useEffect(resetLocale, [resetLocale])

  const saveIdentity = useMutation({
    mutationFn: () => {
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
      const currentMp = String(mp.winCondition ?? mp.win_condition ?? "Score")
      // Keep Bancho lobby scoremode in sync unless staff already set a deliberate override.
      const shouldSyncMp =
        !currentMp
        || currentMp === "Score"
        || currentMp === banchoLabel
      const nextTeamSize = Number(teamSize) || 1
      // Team size is the edition default for lobby cupo (playersPerSide).
      const nextMatchRules = {
        ...matchRules,
        playersPerSide: nextTeamSize,
        ...(shouldSyncMp ? { mp: { ...mp, winCondition: banchoLabel } } : {}),
      }
      return patchEdition(editionId, {
        name: name.trim() || undefined,
        shortName: shortName.trim() || undefined,
        gamemode,
        winCondition,
        teamSize: nextTeamSize,
        teamRoster: Number(teamRoster) || 1,
        teamFormationMode,
        settings: {
          ...editionSettings,
          teamIconPolicy,
          match_rules: nextMatchRules,
        },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:edition.identitySaved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  const saveLocale = useMutation({
    mutationFn: () =>
      patchTournament(tournamentId, {
        settings: { ...(asRecord(tournament.settings) ?? {}), language, timezone },
      }),
    onSuccess: () => {
      setLocale(language)
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-tournament", tournamentId] })
      void qc.invalidateQueries({ queryKey: ["tournament-locale", tournamentId] })
    },
    onError: (e) => notify.error(e),
  })

  const removeEdition = useMutation({
    mutationFn: () => deleteEdition(editionId),
    onSuccess: () => {
      notify.success(t("dashboard:edition.editionDeleted"))
      router.push(backHref)
    },
    onError: (e) => notify.error(e),
  })

  async function confirmDelete() {
    const ok = await feedback.confirm({
      title: t("dashboard:edition.deleteEdition"),
      description: t("dashboard:edition.deleteCannotUndo"),
      destructive: true,
      confirmLabel: t("dashboard:common.delete"),
    })
    if (ok) removeEdition.mutate()
  }

  const timezoneOptions = useMemo(
    () => [...new Set([timezone, detectDeviceTimezone(), ...listIanaTimezones()])],
    [timezone],
  )

  return (
    <Stack spacing="loose">
      <SettingsCard>
        <SettingsGrid>
          <FormField label={t("dashboard:edition.editionName")} description={t("dashboard:edition.nameHint")}>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t("dashboard:edition.shortName")} description={t("dashboard:edition.shortNameHint")}>
            <Input value={shortName} onChange={(e) => setShortName(e.target.value)} />
          </FormField>
          <FormField
            label={t("dashboard:edition.gamemode")}
            description={t("dashboard:edition.gamemodeHint")}
            optionsHelp={[
              { label: "osu!", description: t("dashboard:edition.gamemodeHelp.osu") },
              { label: "Taiko", description: t("dashboard:edition.gamemodeHelp.taiko") },
              { label: "Catch", description: t("dashboard:edition.gamemodeHelp.fruits") },
              { label: "Mania", description: t("dashboard:edition.gamemodeHelp.mania") },
            ]}
          >
            <EntitySelect
              value={gamemode}
              onValueChange={(next) => setGamemode(next ?? "osu")}
              options={[
                { value: "osu", label: "osu!" },
                { value: "taiko", label: "Taiko" },
                { value: "fruits", label: "Catch" },
                { value: "mania", label: "Mania" },
              ]}
            />
          </FormField>
          <FormField
            label={t("dashboard:edition.winCondition")}
            description={t("dashboard:edition.winConditionHint")}
            optionsHelp={[
              { label: "Score", description: t("dashboard:edition.winConditionHelp.score") },
              { label: "Accuracy", description: t("dashboard:edition.winConditionHelp.accuracy") },
              { label: "Combo", description: t("dashboard:edition.winConditionHelp.combo") },
              { label: "ScoreV2", description: t("dashboard:edition.winConditionHelp.score_v2") },
            ]}
          >
            <EntitySelect
              value={winCondition}
              onValueChange={(next) => setWinCondition(next ?? "score")}
              options={[
                { value: "score", label: "Score" },
                { value: "accuracy", label: "Accuracy" },
                { value: "combo", label: "Combo" },
                { value: "score_v2", label: "ScoreV2" },
              ]}
            />
          </FormField>
          <FormField label={t("dashboard:edition.teamSize")} description={t("dashboard:edition.teamSizeHint")}>
            <Input type="number" min={1} value={teamSize} onChange={(e) => setTeamSize(e.target.value)} />
          </FormField>
          <FormField label={t("dashboard:edition.teamRoster")} description={t("dashboard:edition.teamRosterHint")}>
            <Input type="number" min={1} value={teamRoster} onChange={(e) => setTeamRoster(e.target.value)} />
          </FormField>
          <FormField
            label={t("dashboard:edition.teamFormation")}
            description={t("dashboard:edition.teamFormationHint")}
            optionsHelp={[
              {
                label: t("dashboard:edition.teamFormationPlayers"),
                description: t("dashboard:edition.teamFormationHelp.players"),
              },
              {
                label: t("dashboard:edition.teamFormationStaff"),
                description: t("dashboard:edition.teamFormationHelp.staff"),
              },
            ]}
          >
            <EntitySelect
              value={teamFormationMode}
              onValueChange={(next) => setTeamFormationMode(normalizeTeamFormationMode(next))}
              options={[
                { value: "players", label: t("dashboard:edition.teamFormationPlayers") },
                { value: "staff", label: t("dashboard:edition.teamFormationStaff") },
              ]}
            />
          </FormField>
          <FormField
            label={t("dashboard:edition.teamIconPolicy")}
            description={t("dashboard:edition.teamIconPolicyHint")}
            optionsHelp={[
              {
                label: t("dashboard:edition.teamIconPolicyFlag"),
                description: t("dashboard:edition.teamIconPolicyHelp.flag"),
              },
              {
                label: t("dashboard:edition.teamIconPolicyCustom"),
                description: t("dashboard:edition.teamIconPolicyHelp.custom"),
              },
              {
                label: t("dashboard:edition.teamIconPolicyEither"),
                description: t("dashboard:edition.teamIconPolicyHelp.either"),
              },
            ]}
          >
            <EntitySelect
              value={teamIconPolicy}
              onValueChange={(next) => setTeamIconPolicy(next ?? "either")}
              options={[
                { value: "flag", label: t("dashboard:edition.teamIconPolicyFlag") },
                { value: "custom", label: t("dashboard:edition.teamIconPolicyCustom") },
                { value: "either", label: t("dashboard:edition.teamIconPolicyEither") },
              ]}
            />
          </FormField>
        </SettingsGrid>
        <SettingsActions
          saving={saveIdentity.isPending}
          onSave={() => saveIdentity.mutate()}
          onClear={resetIdentity}
        />
      </SettingsCard>

      <SettingsCard title={t("dashboard:settings.languageAndTimezone")}>
        <SettingsGrid>
          <FormField label={t("dashboard:settings.language")} description={t("dashboard:settings.languageHint")}>
            <EntitySelect
              value={language}
              onValueChange={(next) => setLanguage((next as Locale) ?? "en")}
              options={locales.map((code) => ({ value: code, label: localeNativeNames[code] }))}
            />
          </FormField>
          <FormField label={t("dashboard:settings.timezone")} description={t("dashboard:settings.timezoneHint")}>
            <Combobox
              strict
              value={timezone}
              onValueChange={setTimezone}
              options={timezoneOptions}
              placeholder="UTC"
              emptyText={t("dashboard:settings.timezoneEmpty")}
              aria-label={t("dashboard:settings.timezone")}
            />
            <Toolbar>
              <Button type="button" variant="ghost" size="sm" onClick={() => setTimezone(detectDeviceTimezone())}>
                {t("dashboard:settings.timezoneDetect")}
              </Button>
            </Toolbar>
          </FormField>
        </SettingsGrid>
        <SettingsActions saving={saveLocale.isPending} onSave={() => saveLocale.mutate()} onClear={resetLocale} />
      </SettingsCard>

      <SettingsCard title={t("dashboard:edition.editionStatus")} description={t("dashboard:edition.editionStatusHint")}>
        <Toolbar>
          <EditionStatusSelect editionId={editionId} canEdit />
        </Toolbar>
      </SettingsCard>

      <SettingsCard title={t("dashboard:settings.danger")}>
        <Text muted>{t("dashboard:edition.deleteCannotUndo")}</Text>
        <Toolbar>
          <Button variant="destructive" loading={removeEdition.isPending} onClick={() => void confirmDelete()}>
            {t("dashboard:edition.deleteEdition")}
          </Button>
        </Toolbar>
      </SettingsCard>
    </Stack>
  )
}
