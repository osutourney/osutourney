"use client"

import {
  Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Stack, Switch, Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SettingsSwitchRow } from "@/features/settings/settings-card"
import { listEditionDivisions, setDivisionMode } from "@/lib/divisions-api"
import { editionModules } from "@/lib/edition-portal-theme"

type Row = Record<string, unknown>

/**
 * The "Divisions" function applies at once, not with the save bar: turning it off deletes every
 * division but the chosen one, so it asks first.
 */
export function DivisionModeRow({ edition, tournament, editionId }: { edition: Row; tournament: Row; editionId: string }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [asking, setAsking] = useState(false)
  const [keep, setKeep] = useState<string | null>(null)
  const multi = editionModules({ ...edition, tournament }).multiDivision
  const underway = ["active", "completed", "archived"].includes(String(edition.status ?? "draft"))
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", editionId],
    queryFn: () => listEditionDivisions(editionId),
  })
  const rows = (divisions.data ?? []) as Row[]
  const preferred = rows.find((row) => row.isDefault) ?? rows[0]
  const kept = keep ?? (preferred ? String(preferred.id) : null)

  const change = useMutation({
    mutationFn: (next: boolean) => setDivisionMode(editionId, next, next ? undefined : (kept ?? undefined)),
    onSuccess: () => {
      setAsking(false)
      notify.success(t("dashboard:common.saved"))
      // Teams, players, rounds and brackets may all have moved.
      void qc.invalidateQueries()
    },
    onError: (error) => notify.error(error),
  })

  return (
    <>
      <SettingsSwitchRow
        title={t("dashboard:settings.module.multiDivision.title")}
        description={t("dashboard:settings.module.multiDivision.description")}
        control={
          <Switch
            checked={multi}
            disabled={underway || change.isPending || divisions.isLoading || divisions.isError}
            onCheckedChange={(on) => {
              if (!on && rows.length > 1) setAsking(true)
              else change.mutate(on)
            }}
            aria-label={t("dashboard:settings.module.multiDivision.title")}
          />
        }
      />
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:settings.singleDivision.title")}</DialogTitle>
            <DialogDescription>{t("dashboard:settings.singleDivision.warning")}</DialogDescription>
          </DialogHeader>
          <Stack>
            <FormField label={t("dashboard:settings.singleDivision.keep")}>
              <EntitySelect
                value={kept}
                onValueChange={(next) => setKeep(next)}
                options={rows.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
                aria-label={t("dashboard:settings.singleDivision.keep")}
              />
            </FormField>
            <Toolbar>
              <Button variant="outline" onClick={() => setAsking(false)}>
                {t("dashboard:settings.singleDivision.cancel")}
              </Button>
              <Button variant="destructive" loading={change.isPending} disabled={!kept} onClick={() => change.mutate(false)}>
                {t("dashboard:settings.singleDivision.confirm")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  )
}
