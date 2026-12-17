"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo } from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { useAuth } from "@/features/auth/auth-provider"
import { useNotify } from "@/components/notify/toast"
import { getMeInEdition } from "@/features/site/api"
import { PortalRosterList } from "@/features/site/portal-team-card"
import { idOf, teamLogo, teamName, type PortalRow } from "@/features/site/portal-data"
import { ensureEditionTeamWorkspace } from "@/features/sheets/api"
import { sheetIdFromEnsureResult } from "@/lib/workspace-rows"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function EditionMyTeamClient({
  lng,
  tournamentId,
  editionId,
  initialEdition,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
}) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const router = useRouter()
  const { user, loading: authLoading, login } = useAuth()
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const myTeamBase = `${base}/my-team`

  const editionName = useMemo(() => {
    if (initialEdition && typeof initialEdition.name === "string") return initialEdition.name
    return ""
  }, [initialEdition])

  const isLivePace = useMemo(() => {
    const settings =
      initialEdition?.settings &&
      typeof initialEdition.settings === "object" &&
      !Array.isArray(initialEdition.settings)
        ? (initialEdition.settings as Record<string, unknown>)
        : {}
    const structure =
      settings.structure &&
      typeof settings.structure === "object" &&
      !Array.isArray(settings.structure)
        ? (settings.structure as Record<string, unknown>)
        : {}
    return structure.pace === "live"
  }, [initialEdition])

  const me = useQuery({
    queryKey: ["edition-me", editionId],
    queryFn: () => getMeInEdition(editionId),
    enabled: Boolean(user),
  })

  const openSheet = useMutation({
    mutationFn: () => ensureEditionTeamWorkspace(editionId),
    onSuccess: (data) => {
      const sheetId = sheetIdFromEnsureResult(data as Record<string, unknown>)
      if (!sheetId) {
        notify.error(t("edition.myTeamSheetMissing"))
        return
      }
      router.push(`/${lng}/sheets/${sheetId}`)
    },
    onError: (e) => notify.error(e),
  })

  if (authLoading) return <LoadingState>{t("common.loading")}</LoadingState>

  if (!user) {
    return (
      <Stack spacing="loose">
        <PageHeader title={t("edition.myTeam")} description={t("edition.myTeamDescription")} />
        <EmptyState title={t("edition.myTeamSignIn")} description={t("edition.myTeamSignInHint")}>
          <Button onClick={() => login(`${window.location.origin}${myTeamBase}`)}>
            {t("auth.login")}
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  const team = me.data?.team as PortalRow | null | undefined
  const teammates = (me.data?.teammates ?? []) as PortalRow[]
  const captainUserId = team?.captain_id != null ? String(team.captain_id) : ""
  const teamLabel = team ? teamName(team) : ""
  const playerBase = `${base}/players`

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("edition.myTeam")}
        description={
          editionName
            ? `${t("edition.myTeamDescription")} · ${editionName}`
            : t("edition.myTeamDescription")
        }
        actions={
          <Toolbar>
            {isLivePace ? null : (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  render={<Link href={`${myTeamBase}/availability`} />}
                >
                  {t("nav.availability")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  render={<Link href={`${myTeamBase}/scheduling`} />}
                >
                  {t("dashboard:nav.scheduling")}
                </Button>
              </>
            )}
            <Button size="sm" variant="ghost" render={<Link href={base} />}>
              {t("edition.portal")}
            </Button>
          </Toolbar>
        }
      />

      {me.isLoading ? <LoadingState>{t("common.loading")}</LoadingState> : null}
      {me.error ? <Text className="toast--error">{t("edition.myTeamFailed")}</Text> : null}

      {!me.isLoading && !team ? (
        <EmptyState
          title={t("edition.myTeamEmpty")}
          description={t("edition.myTeamEmptyHint")}
        />
      ) : null}

      {team ? (
        <Panel variant="glass">
          <Panel.Header>
            <Stack row between full spacing="tight" className="portal-team-card__head">
              <Stack row spacing="tight" className="portal-team-card__identity">
                <EntityThumb
                  kind="icon"
                  src={teamLogo(team) ?? undefined}
                  name={teamLabel}
                  className="portal-team-card__logo"
                />
                <Stack spacing="tight">
                  <Text style={{ fontWeight: 700 }}>{teamLabel || labelOf(team)}</Text>
                  <Stack row spacing="tight" className="portal-person__roles">
                    {me.data?.isCaptain ? (
                      <StatusChip
                        kind="player"
                        status="active"
                        label={t("edition.teamCaptain")}
                      />
                    ) : null}
                    {me.data?.isEditor && !me.data?.isCaptain ? (
                      <StatusChip
                        kind="player"
                        status="pending"
                        label={t("edition.myTeamEditor")}
                      />
                    ) : null}
                    {team.status ? (
                      <StatusChip kind="team" status={String(team.status)} />
                    ) : null}
                  </Stack>
                </Stack>
              </Stack>
              <Button
                onClick={() => openSheet.mutate()}
                loading={openSheet.isPending}
              >
                {t("edition.openTeamSheet")}
              </Button>
            </Stack>
          </Panel.Header>
          <Panel.Body>
            <Text muted style={{ marginBottom: "var(--space-3)" }}>
              {t("edition.teamRoster")}
            </Text>
            {teammates.length === 0 ? (
              <Text muted>{t("edition.teamRosterEmpty")}</Text>
            ) : (
              <PortalRosterList
                lng={lng}
                roster={teammates}
                captainUserId={captainUserId}
                playerBase={playerBase}
              />
            )}
            {me.data?.player ? (
              <Text muted>
                {t("edition.myTeamYourPlayer")} · #{idOf(me.data.player.id)}
              </Text>
            ) : null}
          </Panel.Body>
        </Panel>
      ) : null}
    </Stack>
  )
}