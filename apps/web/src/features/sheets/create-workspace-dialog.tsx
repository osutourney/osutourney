"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { workspaceSheetHref } from "@/lib/workspace-rows"
import { createStandaloneWorkspace } from "./api"

/** Creates an independent (not edition-linked) team workspace and opens it. */
export function CreateWorkspaceDialog({
  lng,
  open,
  onOpenChange,
}: {
  lng: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const qc = useQueryClient()
  const [name, setName] = useState("")
  const [teamSize, setTeamSize] = useState("4")
  const [teamRoster, setTeamRoster] = useState("4")
  const [winCondition, setWinCondition] = useState<string | null>("score_v2")

  const winOptions = useMemo(
    () => [
      { value: "score", label: "Score", help: "Score" },
      { value: "accuracy", label: "Accuracy", help: "Accuracy" },
      { value: "combo", label: "Combo", help: "Combo" },
      { value: "score_v2", label: "Score V2", help: "ScoreV2" },
    ],
    [],
  )

  const create = useMutation({
    mutationFn: () =>
      createStandaloneWorkspace({
        name: name.trim(),
        team_size: Number(teamSize) || 1,
        team_roster: Number(teamRoster) || 1,
        win_condition: winCondition ?? "score_v2",
      }),
    onSuccess: (row) => {
      notify.success(t("dashboard:sheets.workspaceCreated"))
      onOpenChange(false)
      setName("")
      void qc.invalidateQueries({ queryKey: ["my-workspaces"] })
      window.location.assign(workspaceSheetHref(lng, row))
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:sheets.createDialogTitle")}</DialogTitle>
          <DialogDescription>{t("dashboard:sheets.createDialogDescription")}</DialogDescription>
        </DialogHeader>
        <Stack spacing="loose">
          <FormField label={t("dashboard:sheets.workspaceNameField")}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("dashboard:sheets.workspaceNameField")}
            />
          </FormField>
          <Toolbar>
            <FormField
              label={t("dashboard:sheets.teamSizeField")}
              description={t("dashboard:edition.teamSizeHint")}
            >
              <Input
                type="number"
                min={1}
                max={16}
                value={teamSize}
                onChange={(e) => setTeamSize(e.target.value)}
              />
            </FormField>
            <FormField
              label={t("dashboard:sheets.teamRosterField")}
              description={t("dashboard:edition.teamRosterHint")}
            >
              <Input
                type="number"
                min={1}
                max={32}
                value={teamRoster}
                onChange={(e) => setTeamRoster(e.target.value)}
              />
            </FormField>
          </Toolbar>
          <FormField
            label={t("dashboard:edition.winCondition")}
            description={t("dashboard:edition.winConditionHint")}
            optionsHelp={winOptions.map((option) => ({
              label: option.label,
              description: t(`dashboard:rules.winConditionHelp.${option.help}`),
            }))}
          >
            <EntitySelect
              value={winCondition}
              onValueChange={setWinCondition}
              options={winOptions.map(({ value, label }) => ({ value, label }))}
            />
          </FormField>
          <Toolbar>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button
              disabled={!name.trim()}
              loading={create.isPending}
              onClick={() => create.mutate()}
            >
              {t("dashboard:sheets.createSubmit")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
