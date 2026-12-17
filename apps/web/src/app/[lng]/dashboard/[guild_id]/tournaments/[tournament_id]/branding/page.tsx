"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  LoadingState,
  PageHeader,
  Stack,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { getTournament, patchTournament } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { TournamentBrandingPanel } from "@/features/tournament-branding/tournament-branding-panel"
import { useCanonicalPublicRoute } from "@/hooks/use-canonical-public-route"

export default function DashboardTournamentBrandingPage() {
  const { t } = useSiteI18n()
  const { tournament_id, guild_id } = useParams<{ tournament_id: string; guild_id: string }>()
  const notify = useNotify()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [shortName, setShortName] = useState("")
  const [description, setDescription] = useState("")

  const tournament = useQuery({
    queryKey: ["dash-tournament", tournament_id],
    queryFn: () => getTournament(tournament_id),
  })
  useCanonicalPublicRoute({ tournament: tournament.data ?? null })

  const save = useMutation({
    mutationFn: () =>
      patchTournament(tournament_id, {
        name: name.trim(),
        shortName: shortName.trim(),
        description: description.trim() || null,
      }),
    onSuccess: () => {
      notify.success(t("dashboard:tournament.settingsSaved"))
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ["dash-tournament", tournament_id] })
    },
    onError: (e) => notify.error(e),
  })

  function openDetails() {
    const data = (tournament.data ?? {}) as Record<string, unknown>
    setName(String(data.name ?? ""))
    setShortName(String(data.shortName ?? data.short_name ?? ""))
    setDescription(typeof data.description === "string" ? data.description : "")
    setOpen(true)
  }

  if (tournament.isLoading) return <LoadingState />

  return (
    <Stack spacing="loose" className="dash-page">
      <PageHeader
        title={t("dashboard:nav.branding")}
        description={t("dashboard:tournament.branding.hint")}
        actions={
          <Button size="sm" variant="secondary" onClick={openDetails}>
            {t("dashboard:tournament.settings")}
          </Button>
        }
      />

      <TournamentBrandingPanel
        tournamentId={tournament_id}
        guildId={guild_id}
        tournament={tournament.data}
        t={t}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:tournament.settings")}</DialogTitle>
            <DialogDescription>{t("dashboard:tournament.settingsDescription")}</DialogDescription>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:common.name")}
              description={t("dashboard:tournament.nameHint")}
            >
              <Input value={name} maxLength={128} onChange={(e) => setName(e.target.value)} autoFocus />
            </FormField>
            <FormField
              label={t("dashboard:tournament.shortName")}
              description={t("dashboard:tournament.shortNameHint")}
            >
              <Input value={shortName} maxLength={32} onChange={(e) => setShortName(e.target.value)} />
            </FormField>
            <FormField
              label={t("dashboard:tournament.descriptionLabel")}
              description={t("dashboard:tournament.descriptionHint")}
            >
              <Textarea
                value={description}
                rows={4}
                onChange={(e) => setDescription(e.target.value)}
              />
            </FormField>
            <Toolbar>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                disabled={!name.trim() || !shortName.trim()}
                loading={save.isPending}
                onClick={() => save.mutate()}
              >
                {t("dashboard:common.save")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </Stack>
  )
}
