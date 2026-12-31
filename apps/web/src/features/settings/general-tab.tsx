"use client"

import { useRuleImpact } from "@/components/use-rule-impact"
import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { locales, localeNativeNames, type Locale } from "@osutourney/i18n"
import {
  Button,
  Combobox,
  IconButton,
  Input,
  NumberStepper,
  Segmented,
  Stack,
  Toolbar, Text } from "@osutourney/ui"
import {
  IconArrowsShuffle,
  IconCurrentLocation,
  IconFlag,
  IconPhoto,
} from "@tabler/icons-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { EditionStatusSelect } from "@/features/screening/edition-status-select"
import { FormField } from "@/components/form-field"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { deleteEdition, patchEdition, patchTournament } from "@/lib/dashboard-api"
import { useTournamentLocale } from "@/features/i18n/tournament-locale"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readTournamentSettings } from "@/lib/edition-config"
import { GamemodeField, TeamFormationField, WinConditionField } from "@/features/settings/edition-fields"
import { sameDraft, SettingsCard, SettingsGrid, SettingsSaveBar } from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import { detectDeviceTimezone, listIanaTimezones } from "@/lib/tournament-timezone"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { patchedTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"

type Row = Record<string, unknown>

type IdentityDraft = {
  name: string
  shortName: string
  gamemode: string
  winCondition: string
  teamSize: string
  teamRoster: string
  /** "0": a team only needs the players on the field. */
  teamRosterMin: string
  teamFormationMode: string
  teamIconPolicy: string
}

/** `"auto"`: nobody chose one, so each visitor sees the site in their own language. */
type LocaleDraft = { language: Locale | "auto"; timezone: string }

const BANCHO_WIN_CONDITION: Record<string, string> = {
  score: "Score",
  score_v2: "ScoreV2",
  accuracy: "Accuracy",
  combo: "Combo",
}

function identityFrom(edition: Row): IdentityDraft {
  return {
    name: String(edition.name ?? ""),
    shortName: String(edition.shortName ?? edition.short_name ?? ""),
    gamemode: String(edition.gamemode ?? "osu"),
    winCondition: String(edition.winCondition ?? edition.win_condition ?? "score"),
    teamSize: String(edition.teamSize ?? edition.team_size ?? "4"),
    teamRoster: String(edition.teamRoster ?? edition.team_roster ?? "8"),
    teamRosterMin: String(edition.teamRosterMin ?? edition.team_roster_min ?? "0"),
    teamFormationMode: normalizeTeamFormationMode(edition.teamFormationMode ?? edition.team_formation_mode),
    teamIconPolicy: String(readStoredEditionSettings(edition.settings).teamIconPolicy ?? "either"),
  }
}

/** Settings → General: edition, teams, language / time zone, status and a folded danger zone. One save bar. */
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
  const rules = useRuleImpact(editionId)

  const tournamentSettings = useMemo(() => readTournamentSettings(tournament.settings), [tournament.settings])
  const editionSettings = readStoredEditionSettings(edition.settings)

  const identityBase = useMemo(() => identityFrom(edition), [edition])
  const localeBase = useMemo<LocaleDraft>(
    () => ({ language: tournamentSettings.language ?? "auto", timezone: tournamentSettings.timezone }),
    [tournamentSettings],
  )
  const [identity, setIdentity] = useState<IdentityDraft>(identityBase)
  const [locale, setLocaleDraft] = useState<LocaleDraft>(localeBase)
  useEffect(() => setIdentity(identityBase), [identityBase])
  useEffect(() => setLocaleDraft(localeBase), [localeBase])

  const patchIdentity = (partial: Partial<IdentityDraft>) => setIdentity((current) => ({ ...current, ...partial }))
  const identityDirty = !sameDraft(identity, identityBase)
  const localeDirty = !sameDraft(locale, localeBase)

  const saveIdentity = useMutation({
    mutationFn: async () => {
      const {
        name, shortName, gamemode, winCondition, teamSize, teamRoster, teamRosterMin, teamFormationMode, teamIconPolicy,
      } = identity
      const banchoLabel = BANCHO_WIN_CONDITION[winCondition] ?? "Score"
      const matchRules = asRecord(editionSettings.match_rules) ?? {}
      const mp = asRecord(matchRules.mp) ?? {}
      const currentMp = String(mp.winCondition ?? mp.win_condition ?? "Score")
      // Keep Bancho lobby scoremode in sync unless staff already set a deliberate override.
      const shouldSyncMp = !currentMp || currentMp === "Score" || currentMp === banchoLabel
      const nextTeamSize = Number(teamSize) || 1
      // Team size is the edition default for lobby cupo (playersPerSide).
      const nextMatchRules = {
        ...matchRules,
        playersPerSide: nextTeamSize,
        ...(shouldSyncMp ? { mp: { ...mp, winCondition: banchoLabel } } : {}),
      }
      const roster = { teamRoster: Number(teamRoster) || 1, teamRosterMin: Number(teamRosterMin) || null }
      if (!(await rules.confirmRuleChange(roster))) return false
      await patchEdition(editionId, {
        name: name.trim() || undefined,
        shortName: shortName.trim() || undefined,
        gamemode,
        winCondition,
        teamSize: nextTeamSize,
        ...roster,
        teamFormationMode,
        settings: patchedEditionSettings(edition.settings, { teamIconPolicy, match_rules: nextMatchRules }),
      })
      return true
    },
    onSuccess: (saved) => {
      if (!saved) return
      notify.success(t("dashboard:edition.identitySaved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  const chosenLanguage = locale.language === "auto" ? null : locale.language
  const saveLocale = useMutation({
    mutationFn: () =>
      patchTournament(tournamentId, {
        settings: patchedTournamentSettings(tournament.settings, { language: chosenLanguage, timezone: locale.timezone }),
      }),
    onSuccess: () => {
      setLocale(chosenLanguage)
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-tournament", tournamentId] })
    },
    onError: (e) => notify.error(e),
  })

  const saveAll = () => {
    if (identityDirty) saveIdentity.mutate()
    if (localeDirty) saveLocale.mutate()
  }
  const discardAll = () => {
    setIdentity(identityBase)
    setLocaleDraft(localeBase)
  }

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
    () => [...new Set([locale.timezone, detectDeviceTimezone(), ...listIanaTimezones()])],
    [locale.timezone],
  )

  return (
    <Stack>
      <SettingsCard level="required" title={t("dashboard:settings.sectionEdition")}>
        <SettingsGrid columns={2}>
          <FormField label={t("dashboard:edition.editionName")} description={t("dashboard:edition.nameHint")}>
            <Input value={identity.name} onChange={(e) => patchIdentity({ name: e.target.value })} />
          </FormField>
          <FormField label={t("dashboard:edition.shortName")} description={t("dashboard:edition.shortNameHint")}>
            <Input value={identity.shortName} onChange={(e) => patchIdentity({ shortName: e.target.value })} />
          </FormField>
          <GamemodeField disabled={rules.locked} value={identity.gamemode} onChange={(gamemode) => patchIdentity({ gamemode })} />
          <WinConditionField
            value={identity.winCondition}
            onChange={(winCondition) => patchIdentity({ winCondition })}
          />
        </SettingsGrid>
      </SettingsCard>

      <SettingsCard level="required" title={t("dashboard:settings.sectionTeams")}>
        {rules.locked ? <Text muted>{t("dashboard:edition.rulesLocked")}</Text> : null}
        <SettingsGrid columns={4}>
          <FormField label={t("dashboard:edition.teamSize")} description={t("dashboard:edition.teamSizeHint")}>
            <NumberStepper
              min={1}
              max={16}
              aria-label={t("dashboard:edition.teamSize")}
              disabled={rules.locked}
              value={identity.teamSize}
              onChange={(teamSize) => patchIdentity({ teamSize })}
            />
          </FormField>
          <FormField label={t("dashboard:edition.teamRoster")} description={t("dashboard:edition.teamRosterHint")}>
            <NumberStepper
              min={1}
              max={32}
              aria-label={t("dashboard:edition.teamRoster")}
              value={identity.teamRoster}
              onChange={(teamRoster) => patchIdentity({ teamRoster })}
            />
          </FormField>
          <FormField label={t("dashboard:edition.teamRosterMin")} description={t("dashboard:edition.teamRosterMinHint")}>
            <NumberStepper
              min={0}
              max={32}
              aria-label={t("dashboard:edition.teamRosterMin")}
              value={identity.teamRosterMin}
              onChange={(teamRosterMin) => patchIdentity({ teamRosterMin })}
            />
          </FormField>
          <TeamFormationField
            disabled={rules.locked}
            className="prop-field--span-2"
            value={identity.teamFormationMode}
            onChange={(teamFormationMode) => patchIdentity({ teamFormationMode })}
          />
          <FormField
            className="prop-field--span-full"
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
            <Segmented
              aria-label={t("dashboard:edition.teamIconPolicy")}
              value={identity.teamIconPolicy}
              onValueChange={(teamIconPolicy) => patchIdentity({ teamIconPolicy })}
              options={[
                { value: "flag", label: t("dashboard:edition.teamIconPolicyFlag"), icon: <IconFlag size={16} /> },
                { value: "custom", label: t("dashboard:edition.teamIconPolicyCustom"), icon: <IconPhoto size={16} /> },
                { value: "either", label: t("dashboard:edition.teamIconPolicyEither"), icon: <IconArrowsShuffle size={16} /> },
              ]}
            />
          </FormField>
        </SettingsGrid>
      </SettingsCard>

      <SettingsCard level="required" title={t("dashboard:settings.languageAndTimezone")}>
        <SettingsGrid columns={2}>
          <FormField label={t("dashboard:settings.language")} description={t("dashboard:settings.languageHint")}>
            <Segmented
              aria-label={t("dashboard:settings.language")}
              value={locale.language}
              onValueChange={(language) => setLocaleDraft({ ...locale, language })}
              options={[
                { value: "auto" as const, label: t("dashboard:settings.languageAuto") },
                ...locales.map((code) => ({ value: code, label: localeNativeNames[code] })),
              ]}
            />
          </FormField>
          <FormField label={t("dashboard:settings.timezone")} description={t("dashboard:settings.timezoneHint")}>
            <div className="settings-inline">
              <Combobox
                strict
                value={locale.timezone}
                onValueChange={(timezone) => setLocaleDraft({ ...locale, timezone })}
                options={timezoneOptions}
                placeholder="UTC"
                emptyText={t("dashboard:settings.timezoneEmpty")}
                aria-label={t("dashboard:settings.timezone")}
              />
              <IconButton
                type="button"
                variant="ghost"
                aria-label={t("dashboard:settings.timezoneDetect")}
                title={t("dashboard:settings.timezoneDetect")}
                onClick={() => setLocaleDraft({ ...locale, timezone: detectDeviceTimezone() })}
              >
                <IconCurrentLocation size={18} />
              </IconButton>
            </div>
          </FormField>
        </SettingsGrid>
      </SettingsCard>

      <SettingsCard title={t("dashboard:edition.editionStatus")} description={t("dashboard:edition.editionStatusHint")}>
        <Toolbar>
          <EditionStatusSelect editionId={editionId} canEdit />
        </Toolbar>
      </SettingsCard>

      <SettingsCard
        title={t("dashboard:settings.danger")}
        description={t("dashboard:edition.deleteCannotUndo")}
        tone="danger"
        collapsible
        defaultOpen={false}
      >
        <Toolbar>
          <Button variant="destructive" loading={removeEdition.isPending} onClick={() => void confirmDelete()}>
            {t("dashboard:edition.deleteEdition")}
          </Button>
        </Toolbar>
      </SettingsCard>

      <SettingsSaveBar
        dirty={identityDirty || localeDirty}
        saving={saveIdentity.isPending || saveLocale.isPending}
        onSave={saveAll}
        onDiscard={discardAll}
      />
    </Stack>
  )
}
