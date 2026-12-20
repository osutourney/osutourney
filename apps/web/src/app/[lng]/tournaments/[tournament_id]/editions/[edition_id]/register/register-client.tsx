"use client"

import {
  Button,
  EmptyState,
  ImagePicker,
  Input,
  LoadingState,
  OptionCards,
  PageHeader,
  Panel,
  PropGrid,
  Section,
  Stack,
  Text,
  Textarea,
  Toolbar,
  type OptionCard,
} from "@osutourney/ui"
import {
  IconArrowRight,
  IconClipboardList,
  IconUser,
  IconUserSearch,
  IconUsersGroup,
} from "@tabler/icons-react"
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

type RegisterPath = "player" | "free_agent" | "team" | "staff"

/**
 * Public registration hub, one path at a time: pick how to take part (player — or, in
 * team editions, free agent / create team — or staff), then only that path's form shows.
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
  const [picked, setPicked] = useState<RegisterPath | null>(null)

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

  const playerBlocked = !open || registered
  const blockedReason = registered ? t("edition.registerOptionDone") : t("edition.registerOptionClosed")
  const paths: OptionCard<RegisterPath>[] = [
    ...(individual
      ? [
          {
            value: "player" as const,
            title: t("edition.registerOptionPlayer"),
            description: t("edition.registerOptionPlayerHint"),
            icon: <IconUser size={20} />,
          },
        ]
      : [
          ...(playersForm
            ? [
                {
                  value: "team" as const,
                  title: t("edition.registerOptionTeam"),
                  description: t("edition.registerOptionTeamHint"),
                  icon: <IconUsersGroup size={20} />,
                },
              ]
            : []),
          {
            value: "free_agent" as const,
            title: t("edition.registerOptionFreeAgent"),
            description: t("edition.registerOptionFreeAgentHint"),
            icon: <IconUserSearch size={20} />,
          },
        ]
    ).map((option) => ({ ...option, disabled: playerBlocked, disabledReason: blockedReason })),
    {
      value: "staff",
      title: t("edition.registerOptionStaff"),
      description: t("edition.registerOptionStaffHint"),
      icon: <IconClipboardList size={20} />,
    },
  ]
  // Preselect the first path still available, so the page always shows one form.
  const fallbackPath = paths.find((option) => !option.disabled)?.value ?? "staff"
  const path = picked && paths.some((option) => option.value === picked && !option.disabled) ? picked : fallbackPath

  const submit = () => {
    if (path === "staff") return applyStaff.mutate()
    if (path === "team") return createTeam.mutate()
    registerPlayer.mutate()
  }
  const pending = registerPlayer.isPending || createTeam.isPending || applyStaff.isPending
  const canSubmit =
    path === "staff"
      ? roles.length > 0
      : path === "team"
        ? teamName.trim().length > 0 && membersOk
        : true
  const submitLabel = {
    player: t("edition.registerPlayer"),
    free_agent: t("edition.registerFreeAgent"),
    team: t("edition.registerTeam"),
    staff: t("edition.registerStaff"),
  }[path]
  const pathTitle = paths.find((option) => option.value === path)?.title ?? ""

  return (
    <Stack spacing="loose">
      {header}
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
      ) : !open ? (
        <Panel variant="glass" tight>
          <Panel.Body>
            <Text muted>{t("edition.registrationClosedHint")}</Text>
          </Panel.Body>
        </Panel>
      ) : null}

      <OptionCards
        aria-label={t("edition.registerChoose")}
        value={path}
        onValueChange={setPicked}
        options={paths}
      />

      <Section title={pathTitle}>
        <form
          className="edition-register__form"
          onSubmit={(event) => {
            event.preventDefault()
            if (canSubmit && !pending) submit()
          }}
        >
          {path === "player" ? <Text muted>{t("edition.registerPlayerIndividualHint")}</Text> : null}
          {path === "free_agent" ? <Text muted>{t("edition.registerFreeAgentHint")}</Text> : null}

          {path === "team" ? (
            <PropGrid columns={2}>
              <FormField
                className="prop-field--span-full"
                label={t("edition.registerTeamName")}
                description={t("edition.registerTeamHint")}
              >
                <Input
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  maxLength={64}
                  autoFocus
                />
              </FormField>
              <FormField
                className="prop-field--span-full"
                label={t("edition.registerTeamMembers")}
                description={t("edition.registerTeamMembersHint", {
                  min: String(memberSlotsNeeded),
                  max: String(memberSlotsMax),
                  size: String(teamSize),
                  roster: String(teamRoster),
                })}
                note={t("edition.registerTeamMembersCount", {
                  count: String(memberNames.length),
                  min: String(memberSlotsNeeded),
                  max: String(memberSlotsMax),
                })}
                invalid={memberNames.length > 0 && !membersOk}
              >
                <Textarea
                  rows={Math.min(6, Math.max(3, memberSlotsNeeded + 1))}
                  value={memberText}
                  onChange={(e) => setMemberText(e.target.value)}
                  placeholder={t("edition.registerTeamMembersPlaceholder")}
                />
              </FormField>
              <FormField label={t("edition.registerTeamIcon")}>
                <ImagePicker
                  shape="square"
                  value={iconFile}
                  onChange={setIconFile}
                  labels={{ choose: t("edition.registerImageChoose"), remove: t("edition.registerImageRemove") }}
                />
              </FormField>
              <FormField label={t("edition.registerTeamBanner")}>
                <ImagePicker
                  shape="wide"
                  value={bannerFile}
                  onChange={setBannerFile}
                  labels={{ choose: t("edition.registerImageChoose"), remove: t("edition.registerImageRemove") }}
                />
              </FormField>
            </PropGrid>
          ) : null}

          {path === "staff" ? (
            <FormField label={t("dashboard:staff.rolesTitle")} description={t("edition.registerStaffHint")}>
              <StaffRoleChecklist value={roles} onChange={setRoles} />
            </FormField>
          ) : null}

          <Toolbar className="edition-register__actions">
            <Button type="submit" disabled={!canSubmit} loading={pending}>
              {submitLabel}
              <IconArrowRight size={16} />
            </Button>
          </Toolbar>
        </form>
      </Section>
    </Stack>
  )
}
