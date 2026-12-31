"use client"

import { Button, Stack, Switch, Toolbar } from "@osutourney/ui"
import { IconRefresh, IconSitemap } from "@tabler/icons-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { patchTournament } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  EDITION_MODULE_KEYS,
  readEditionSettings,
  readTournamentSettings,
  type ModuleVisibility,
} from "@/lib/edition-config"
import { DivisionModeRow } from "@/features/settings/division-mode-row"
import {
  sameDraft,
  SettingsCard,
  SettingsGrid,
  SettingsSaveBar,
  SettingsSwitchRow,
} from "@/features/settings/settings-card"
import { apiSend } from "@/lib/api"
import { patchedTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"

type Row = Record<string, unknown>

/** Settings → Advanced: the edition modules (Statistics, Screenings, Divisions, Planner, Community) and maintenance. */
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
        // Divisions are switched on their own row: the save bar leaves them as they were.
        settings: patchedTournamentSettings(tournament.settings, {
          modules: { ...modules, multiDivision: tournamentSettings.modules.multiDivision },
        }),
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

  const modulesDirty = isDraft && !sameDraft(modules, source)

  return (
    <Stack>
      <SettingsCard level="optional"
        title={t("dashboard:settings.modules")}
        description={`${t("dashboard:settings.modulesHint")}${isDraft ? "" : ` ${t("dashboard:settings.modulesFrozen")}`}`}
        badge={isDraft ? undefined : t("dashboard:settings.modulesFrozenBadge")}
      >
        <SettingsGrid>
          <DivisionModeRow edition={edition} tournament={tournament} editionId={editionId} />
          {EDITION_MODULE_KEYS.filter((key) => key !== "multiDivision").map((key) => (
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
        </SettingsGrid>
      </SettingsCard>

      <SettingsCard level="advanced"
        title={t("dashboard:settings.maintenance")}
        description={t("dashboard:settings.maintenanceHint")}
        collapsible
        defaultOpen={false}
      >
        <Toolbar>
          <Button
            variant="outline"
            loading={maintenance.isPending}
            onClick={() => maintenance.mutate("/structure/recompute")}
          >
            <IconSitemap size={16} />
            {t("dashboard:structure.recompute")}
          </Button>
          <Button
            variant="outline"
            loading={maintenance.isPending}
            onClick={() => maintenance.mutate("/lifecycle/refresh")}
          >
            <IconRefresh size={16} />
            {t("dashboard:structure.refreshLifecycle")}
          </Button>
        </Toolbar>
      </SettingsCard>

      <SettingsSaveBar
        dirty={modulesDirty}
        saving={saveModules.isPending}
        onSave={() => saveModules.mutate()}
        onDiscard={resetModules}
      />
    </Stack>
  )
}
