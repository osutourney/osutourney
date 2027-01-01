"use client"

import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Stack } from "@osutourney/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { setMatchTeams } from "@/features/competition/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { labelOf } from "@/components/resource-list"
import { idOf } from "@/features/matches/match-rows"
import { listTeams } from "@/lib/dashboard-api"
import { asPagedList } from "@/lib/paged-list"

const NONE = "none"

/** Staff change of the two teams of a match. */
export function MatchTeamsDialog({
  editionId,
  match,
  onOpenChange,
  onSaved,
}: {
  editionId: string
  match: Record<string, unknown> | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const { t } = useSiteI18n()
  return (
    <Dialog open={match != null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:matches.teams.title")}</DialogTitle>
          <DialogDescription>{t("dashboard:matches.teams.description")}</DialogDescription>
        </DialogHeader>
        {match ? (
          <TeamsForm
            key={String(match.id)}
            editionId={editionId}
            match={match}
            onSaved={() => {
              onSaved()
              onOpenChange(false)
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function TeamsForm({
  editionId,
  match,
  onSaved,
}: {
  editionId: string
  match: Record<string, unknown>
  onSaved: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [home, setHome] = useState(idOf(match, "home_team_id") ?? NONE)
  const [away, setAway] = useState(idOf(match, "away_team_id") ?? NONE)
  const teams = useQuery({
    queryKey: ["teams", editionId, "all"],
    queryFn: () => listTeams({ edition_id: editionId, limit: "500" }),
  })
  const options = [
    { value: NONE, label: t("dashboard:matches.teams.none") },
    ...asPagedList<Record<string, unknown>>(teams.data, 500).items.map((team) => ({
      value: String(team.id),
      label: labelOf(team),
    })),
  ]
  const save = useMutation({
    mutationFn: () =>
      setMatchTeams(String(match.id), {
        home: home === NONE ? null : home,
        away: away === NONE ? null : away,
      }),
    onSuccess: () => {
      notify.success(t("dashboard:matches.teams.saved"))
      onSaved()
    },
    onError: (e) => notify.error(e),
  })
  const field = (label: string, value: string, set: (next: string) => void, other: string) => (
    <FormField label={label}>
      <EntitySelect
        value={value}
        aria-label={label}
        disabled={teams.isLoading}
        options={options.map((option) => ({ ...option, disabled: option.value !== NONE && option.value === other }))}
        onValueChange={(next) => set(next ?? NONE)}
      />
    </FormField>
  )

  return (
    <Stack spacing="loose">
      {field(t("edition.sideRed"), home, setHome, away)}
      {field(t("edition.sideBlue"), away, setAway, home)}
      <Button loading={save.isPending} disabled={teams.isLoading} onClick={() => save.mutate()}>
        {t("dashboard:matches.teams.save")}
      </Button>
    </Stack>
  )
}
