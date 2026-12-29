"use client"

import { toEntityId } from "@/lib/public-id"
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
import { useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { createEdition } from "@/lib/dashboard-api"

const INITIAL = {
  name: "",
  shortName: "",
  gamemode: "osu",
  winCondition: "score",
  teamSize: "4",
  teamRoster: "8",
  teamFormation: "players",
}

export function CreateEditionDialog({
  tournamentRef,
  tournamentId,
  open,
  onOpenChange,
}: {
  /** Public reference sent to the API. */
  tournamentRef: string
  /** Route id, used for the list query key. */
  tournamentId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [form, setForm] = useState(INITIAL)

  function patch(next: Partial<typeof INITIAL>) {
    setForm((current) => ({ ...current, ...next }))
  }

  const create = useMutation({
    mutationFn: () =>
      createEdition({
        tournament_id: toEntityId(tournamentRef),
        name: form.name.trim(),
        status: "draft",
        ...(form.shortName.trim() ? { shortName: form.shortName.trim() } : {}),
        gamemode: form.gamemode,
        winCondition: form.winCondition,
        teamSize: Number(form.teamSize) || 4,
        teamRoster: Number(form.teamRoster) || 8,
        teamFormationMode: form.teamFormation,
      }),
    onSuccess: () => {
      notify.success(t("dashboard:tournament.editionCreated"))
      setForm(INITIAL)
      onOpenChange(false)
      void qc.invalidateQueries({ queryKey: ["dash-editions", tournamentId] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:tournament.createEdition")}</DialogTitle>
          <DialogDescription>{t("dashboard:tournament.emptyEditionsHint")}</DialogDescription>
        </DialogHeader>
        <Stack spacing="tight">
          <FormField
            label={t("dashboard:tournament.editionNamePlaceholder")}
            description={t("dashboard:edition.nameHint")}
          >
            <Input
              value={form.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder={t("dashboard:tournament.editionNamePlaceholder")}
              autoFocus
            />
          </FormField>
          <FormField
            label={t("dashboard:tournament.editionShortName")}
            description={t("dashboard:edition.shortNameHint")}
          >
            <Input
              value={form.shortName}
              maxLength={32}
              onChange={(e) => patch({ shortName: e.target.value })}
            />
          </FormField>
          <FormField
            label={t("dashboard:tournament.editionGamemode")}
            description={t("dashboard:edition.gamemodeHint")}
            optionsHelp={[
              { label: "osu!", description: t("dashboard:edition.gamemodeHelp.osu") },
              { label: "osu!taiko", description: t("dashboard:edition.gamemodeHelp.taiko") },
              { label: "osu!catch", description: t("dashboard:edition.gamemodeHelp.fruits") },
              { label: "osu!mania", description: t("dashboard:edition.gamemodeHelp.mania") },
            ]}
          >
            <EntitySelect
              value={form.gamemode}
              onValueChange={(next) => patch({ gamemode: next ?? "osu" })}
              options={[
                { value: "osu", label: "osu!" },
                { value: "taiko", label: "osu!taiko" },
                { value: "fruits", label: "osu!catch" },
                { value: "mania", label: "osu!mania" },
              ]}
            />
          </FormField>
          <FormField
            label={t("dashboard:tournament.editionWinCondition")}
            description={t("dashboard:edition.winConditionHint")}
            optionsHelp={[
              { label: "Score", description: t("dashboard:edition.winConditionHelp.score") },
              { label: "Accuracy", description: t("dashboard:edition.winConditionHelp.accuracy") },
              { label: "Combo", description: t("dashboard:edition.winConditionHelp.combo") },
              { label: "ScoreV2", description: t("dashboard:edition.winConditionHelp.score_v2") },
            ]}
          >
            <EntitySelect
              value={form.winCondition}
              onValueChange={(next) => patch({ winCondition: next ?? "score" })}
              options={[
                { value: "score", label: "Score" },
                { value: "accuracy", label: "Accuracy" },
                { value: "combo", label: "Combo" },
                { value: "score_v2", label: "ScoreV2" },
              ]}
            />
          </FormField>
          <FormField
            label={t("dashboard:tournament.editionTeamSize")}
            description={t("dashboard:edition.teamSizeHint")}
          >
            <Input
              type="number"
              min={1}
              value={form.teamSize}
              onChange={(e) => patch({ teamSize: e.target.value })}
            />
          </FormField>
          <FormField
            label={t("dashboard:tournament.editionTeamRoster")}
            description={t("dashboard:edition.teamRosterHint")}
          >
            <Input
              type="number"
              min={1}
              value={form.teamRoster}
              onChange={(e) => patch({ teamRoster: e.target.value })}
            />
          </FormField>
          <FormField
            label={t("dashboard:tournament.editionTeamFormation")}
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
              value={form.teamFormation}
              onValueChange={(next) => patch({ teamFormation: next === "staff" ? "staff" : "players" })}
              options={[
                { value: "players", label: t("dashboard:edition.teamFormationPlayers") },
                { value: "staff", label: t("dashboard:edition.teamFormationStaff") },
              ]}
            />
          </FormField>
          <Toolbar>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!form.name.trim()}
              loading={create.isPending}
              onClick={() => create.mutate()}
            >
              {t("dashboard:common.create")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
