"use client"

import { Button, Stack, Switch, Toolbar, Text } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { patchTournament } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  EDITION_MODULE_KEYS,
  readEditionSettings,
  readTournamentSettings,
  type ModuleVisibility,
} from "@/features/settings/config"
import { SettingsActions, SettingsCard, SettingsSwitchRow } from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import { apiSend } from "@/lib/api"

type Row = Record<string, unknown>

/** Settings → Advanced: the four edition modules (Statistics, Screenings, Divisions, Planner) and maintenance. */
export function AdvancedTab({
  edition,
  tournament,
  editionId,
  tournamentId,
}: {
  edition: Row
  tournament: Row
  editionId: string
  tournamentId: string
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const isDraft = String(edition.status ?? "draft") === "draft"

  const tournamentSettings = useMemo(() => readTournamentSettings(tournament.settings), [tournament.settings])
  const editionSettings = useMemo(() => readEditionSettings(edition.settings), [edition.settings])
  // Once the edition leaves draft its modules are frozen: show the snapshot, read-only.
  const source: ModuleVisibility = isDraft
    ? tournamentSettings.modules
    : (editionSettings.modulesSnapshot ?? tournamentSettings.modules)

  const [modules, setModules] = useState<ModuleVisibility>(source)

  const resetModules = useCallback(() => setModules(source), [source])
  useEffect(resetModules, [resetModules])

  const saveModules = useMutation({
    mutationFn: () =>
      patchTournament(tournamentId, {
        settings: { ...(asRecord(tournament.settings) ?? {}), modules },
      }),
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-tournament", tournamentId] })
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (error) => notify.error(error),
  })

  const maintenance = useMutation({
    mutationFn: (path: string) => apiSend(`/dashboard/editions/${editionId}${path}`, "POST", {}),
    onSuccess: () => notify.success(t("dashboard:common.updated")),
    onError: (error) => notify.error(error),
  })

  return (
    <Stack spacing="loose">
      <SettingsCard title={t("dashboard:settings.modules")} description={t("dashboard:settings.modulesHint")}>
        {EDITION_MODULE_KEYS.map((key) => (
          <SettingsSwitchRow
            key={key}
            title={t(`dashboard:settings.module.${key}.title`)}
            description={t(`dashboard:settings.module.${key}.description`)}
            control={
              <Switch
                checked={modules[key]}
                disabled={!isDraft}
                onCheckedChange={(on) => setModules({ ...modules, [key]: on })}
                aria-label={t(`dashboard:settings.module.${key}.title`)}
              />
            }
          />
        ))}
        {isDraft ? (
          <SettingsActions saving={saveModules.isPending} onSave={() => saveModules.mutate()} onClear={resetModules} />
        ) : (
          <Text muted>{t("dashboard:settings.modulesFrozen")}</Text>
        )}
      </SettingsCard>

      <SettingsCard title={t("dashboard:settings.maintenance")} description={t("dashboard:settings.maintenanceHint")}>
        <Toolbar>
          <Button
            variant="outline"
            loading={maintenance.isPending}
            onClick={() => maintenance.mutate("/structure/recompute")}
          >
            {t("dashboard:structure.recompute")}
          </Button>
          <Button
            variant="secondary"
            loading={maintenance.isPending}
            onClick={() => maintenance.mutate("/lifecycle/refresh")}
          >
            {t("dashboard:structure.refreshLifecycle")}
          </Button>
        </Toolbar>
      </SettingsCard>
    </Stack>
  )
}
