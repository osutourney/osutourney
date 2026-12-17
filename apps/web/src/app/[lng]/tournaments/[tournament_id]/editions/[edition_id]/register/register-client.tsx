"use client"

import {
  Button,
  EmptyState,
  Heading,
  Input,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { StaffRoleChecklist } from "@/components/staff-role-checklist"
import { StatusChip } from "@/components/status-chip"
import { useAuth } from "@/features/auth/auth-provider"
import { applyStaffMember } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  createEditionTeamAsPlayer,
  getMeInEdition,
  getSiteEdition,
  registerAsPlayer,
} from "@/features/site/api"
import { editionTeamFormation, isRegistrationOpen } from "@/lib/edition-registration"
import "@/components/shells/portal-modules.css"

/**
 * Public registration hub for one edition: player, team (players form teams), free agent
 * (a player without a team) and staff application. Needs a signed-in user; the API enforces
 * registration windows and capabilities.
 */
export function EditionRegisterClient({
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
  const qc = useQueryClient()
  const { user, loading: authLoading, login } = useAuth()
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const pageUrl = `${base}/register`

  const [teamName, setTeamName] = useState("")
  const [roles, setRoles] = useState<string[]>([])

  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const me = useQuery({
    queryKey: ["edition-me", editionId],
    queryFn: () => getMeInEdition(editionId),
    enabled: Boolean(user),
  })

  const refreshMe = () => qc.invalidateQueries({ queryKey: ["edition-me", editionId] })

  const registerPlayer = useMutation({
    mutationFn: () => registerAsPlayer(editionId),
    onSuccess: () => {
      notify.success(t("edition.registerPlayerDone"))
      void refreshMe()
    },
    onError: (e) => notify.error(e),
  })
  const joinFreeAgent = useMutation({
    mutationFn: () => registerAsPlayer(editionId),
    onSuccess: () => {
      notify.success(t("edition.registerFreeAgentDone"))
      void refreshMe()
      void qc.invalidateQueries({ queryKey: ["free-agents", editionId] })
    },
    onError: (e) => notify.error(e),
  })
  const createTeam = useMutation({
    mutationFn: () => createEditionTeamAsPlayer(editionId, { name: teamName.trim() }),
    onSuccess: () => {
      notify.success(t("edition.registerTeamDone"))
      setTeamName("")
      void refreshMe()
      router.push(`${base}/my-team`)
    },
    onError: (e) => notify.error(e),
  })
  const applyStaff = useMutation({
    mutationFn: () => applyStaffMember(editionId, roles),
    onSuccess: () => {
      notify.success(t("edition.registerStaffDone"))
      setRoles([])
    },
    onError: (e) => notify.error(e),
  })

  if (authLoading || (edition.isLoading && !edition.data)) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const data = edition.data ?? null
  const editionName = typeof data?.name === "string" ? data.name : ""
  const header = (
    <PageHeader
      title={t("edition.register")}
      description={`${t("edition.registerDescription")}${editionName ? ` · ${editionName}` : ""}`}
      actions={
        <Button size="sm" variant="outline" render={<Link href={base} />}>
          {t("edition.portal")}
        </Button>
      }
    />
  )

  if (!user) {
    return (
      <Stack spacing="loose">
        {header}
        <EmptyState
          title={t("edition.registerSignIn")}
          description={t("edition.registerSignInHint")}
        >
          <Button onClick={() => login(`${window.location.origin}${pageUrl}`)}>
            {t("auth.login")}
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  const open = isRegistrationOpen(data)
  const playersForm = editionTeamFormation(data) === "players"
  const player = me.data?.player ?? null
  const team = me.data?.team ?? null
  const registered = Boolean(player)
  const hasTeam = Boolean(team)

  return (
    <Stack spacing="loose">
      {header}
      {!open ? (
        <EmptyState
          title={t("edition.registrationClosed")}
          description={t("edition.registrationClosedHint")}
        />
      ) : null}
      {registered ? (
        <Panel variant="glass" tight>
          <Panel.Body>
            <Toolbar>
              <StatusChip
                kind="player"
                status={typeof player?.status === "string" ? player.status : "registered"}
              />
              <Text>{hasTeam ? t("edition.registerAlreadyTeam") : t("edition.registerAlreadyPlayer")}</Text>
              <Button size="sm" variant="outline" render={<Link href={`${base}/my-team`} />}>
                {t("edition.myTeam")}
              </Button>
            </Toolbar>
          </Panel.Body>
        </Panel>
      ) : null}

      <div className="edition-register__grid">
        <Panel variant="glass">
          <Panel.Header>
            <Heading level={3}>{t("edition.registerPlayer")}</Heading>
          </Panel.Header>
          <Panel.Body>
            <Stack spacing="loose">
              <Text muted>{t("edition.registerPlayerHint")}</Text>
              <Button
                disabled={!open || registered}
                loading={registerPlayer.isPending}
                onClick={() => registerPlayer.mutate()}
              >
                {t("edition.registerPlayer")}
              </Button>
            </Stack>
          </Panel.Body>
        </Panel>

        {playersForm ? (
          <Panel variant="glass">
            <Panel.Header>
              <Heading level={3}>{t("edition.registerTeam")}</Heading>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="loose">
                <FormField
                  label={t("edition.registerTeamName")}
                  description={t("edition.registerTeamHint")}
                >
                  <Input
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    maxLength={64}
                    disabled={!open || hasTeam}
                  />
                </FormField>
                <Button
                  disabled={!open || hasTeam || teamName.trim().length === 0}
                  loading={createTeam.isPending}
                  onClick={() => createTeam.mutate()}
                >
                  {t("edition.registerTeam")}
                </Button>
              </Stack>
            </Panel.Body>
          </Panel>
        ) : null}

        {playersForm ? (
          <Panel variant="glass">
            <Panel.Header>
              <Heading level={3}>{t("edition.registerFreeAgent")}</Heading>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="loose">
                <Text muted>{t("edition.registerFreeAgentHint")}</Text>
                <Button
                  variant="outline"
                  disabled={!open || registered}
                  loading={joinFreeAgent.isPending}
                  onClick={() => joinFreeAgent.mutate()}
                >
                  {t("edition.registerFreeAgent")}
                </Button>
              </Stack>
            </Panel.Body>
          </Panel>
        ) : null}

        <Panel variant="glass">
          <Panel.Header>
            <Heading level={3}>{t("edition.registerStaff")}</Heading>
          </Panel.Header>
          <Panel.Body>
            <Stack spacing="loose">
              <Text muted>{t("edition.registerStaffHint")}</Text>
              <StaffRoleChecklist value={roles} onChange={setRoles} />
              <Button
                loading={applyStaff.isPending}
                disabled={roles.length === 0}
                onClick={() => applyStaff.mutate()}
              >
                {t("edition.registerStaff")}
              </Button>
            </Stack>
          </Panel.Body>
        </Panel>
      </div>
    </Stack>
  )
}
