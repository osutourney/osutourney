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
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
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
  uploadTeamBanner,
  uploadTeamIcon,
} from "@/features/site/api"
import {
  editionTeamFormation,
  editionTeamRoster,
  editionTeamSize,
  isIndividualEdition,
  isRegistrationOpen,
} from "@/lib/edition-registration"
import "@/components/shells/portal-modules.css"

/**
 * Public registration hub: individual → one-click player (auto solo team);
 * team editions → free agent or create team (name, icon, banner, members);
 * staff apply stays secondary.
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
  const [memberText, setMemberText] = useState("")
  const [iconFile, setIconFile] = useState<File | null>(null)
  const [bannerFile, setBannerFile] = useState<File | null>(null)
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

  const data = edition.data ?? null
  const individual = isIndividualEdition(data)
  const playersForm = editionTeamFormation(data) === "players"
  const teamSize = editionTeamSize(data) ?? 1
  const teamRoster = Math.max(teamSize, editionTeamRoster(data) ?? teamSize)
  const memberSlotsNeeded = Math.max(0, teamSize - 1)
  const memberSlotsMax = Math.max(0, teamRoster - 1)

  const memberNames = useMemo(
    () =>
      memberText
        .split(/[\n,;]+/)
        .map((part) => part.trim())
        .filter(Boolean),
    [memberText],
  )

  const registerPlayer = useMutation({
    mutationFn: () => registerAsPlayer(editionId),
    onSuccess: () => {
      notify.success(
        individual ? t("edition.registerPlayerDone") : t("edition.registerFreeAgentDone"),
      )
      void refreshMe()
      if (individual) {
        void qc.invalidateQueries({ queryKey: ["free-agents", editionId] })
        router.push(`${base}/my-team`)
      } else {
        void qc.invalidateQueries({ queryKey: ["free-agents", editionId] })
      }
    },
    onError: (e) => notify.error(e),
  })

  const createTeam = useMutation({
    mutationFn: async () => {
      const team = await createEditionTeamAsPlayer(editionId, {
        name: teamName.trim(),
        memberNames,
      })
      const teamId = String(team.id ?? "")
      if (teamId && iconFile) await uploadTeamIcon(teamId, iconFile)
      if (teamId && bannerFile) await uploadTeamBanner(teamId, bannerFile)
      return team
    },
    onSuccess: () => {
      notify.success(t("edition.registerTeamDone"))
      setTeamName("")
      setMemberText("")
      setIconFile(null)
      setBannerFile(null)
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
  const player = me.data?.player ?? null
  const team = me.data?.team ?? null
  const registered = Boolean(player)
  const hasTeam = Boolean(team)
  const membersOk =
    memberNames.length >= memberSlotsNeeded && memberNames.length <= memberSlotsMax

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
        {individual ? (
          <Panel variant="glass">
            <Panel.Header>
              <Heading level={3}>{t("edition.registerPlayer")}</Heading>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="loose">
                <Text muted>{t("edition.registerPlayerIndividualHint")}</Text>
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
        ) : null}

        {!individual ? (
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
                  loading={registerPlayer.isPending}
                  onClick={() => registerPlayer.mutate()}
                >
                  {t("edition.registerFreeAgent")}
                </Button>
              </Stack>
            </Panel.Body>
          </Panel>
        ) : null}

        {!individual && playersForm ? (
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
                <FormField
                  label={t("edition.registerTeamMembers")}
                  description={t("edition.registerTeamMembersHint", {
                    min: String(memberSlotsNeeded),
                    max: String(memberSlotsMax),
                    size: String(teamSize),
                    roster: String(teamRoster),
                  })}
                >
                  <Textarea
                    rows={Math.min(6, Math.max(3, memberSlotsNeeded + 1))}
                    value={memberText}
                    onChange={(e) => setMemberText(e.target.value)}
                    disabled={!open || hasTeam}
                    placeholder={t("edition.registerTeamMembersPlaceholder")}
                  />
                </FormField>
                <FormField label={t("edition.registerTeamIcon")}>
                  <Input
                    type="file"
                    accept="image/*"
                    disabled={!open || hasTeam}
                    onChange={(e) => setIconFile(e.target.files?.[0] ?? null)}
                  />
                </FormField>
                <FormField label={t("edition.registerTeamBanner")}>
                  <Input
                    type="file"
                    accept="image/*"
                    disabled={!open || hasTeam}
                    onChange={(e) => setBannerFile(e.target.files?.[0] ?? null)}
                  />
                </FormField>
                <Button
                  disabled={!open || hasTeam || teamName.trim().length === 0 || !membersOk}
                  loading={createTeam.isPending}
                  onClick={() => createTeam.mutate()}
                >
                  {t("edition.registerTeam")}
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
