"use client"

import { toEntityId } from "@/lib/public-id"
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FieldDescription,
  Input,
  Panel,
  Stack,
  Text,
  Toolbar,
  IconButton,
} from "@osutourney/ui"
import { IconLink, IconCopy, IconUserMinus, IconCrown } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { EntityThumb } from "@/components/entity"
import { FormField } from "@/components/form-field"
import { StatusChip } from "@/components/status-chip"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  createWorkspaceInvite,
  createWorkspaceJoinLink,
  getWorkspaceJoinLink,
  listWorkspaceInvites,
  removeWorkspaceMember,
  revokeWorkspaceJoinLink,
  setTeamSheetEditor,
  transferTeamCaptain,
} from "@/features/sheets/api"
import { asRecord, asRecordArray } from "@/lib/format-record"

type Member = {
  id: string
  name: string
  avatar: string | null
  /** Plays in the edition team: only the roster of the team can take them out. */
  inTeam: boolean
  /** May also generate lineups. */
  isEditor: boolean
}

function str(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (value != null && value !== "") return String(value)
  }
  return ""
}

function readMembers(workspace: Record<string, unknown> | undefined): Member[] {
  const settings = asRecord(workspace?.settings) ?? {}
  const rows = [
    ...asRecordArray(settings.members),
    ...asRecordArray(workspace?.members),
    ...asRecordArray(settings.players),
  ]
  const map = new Map<string, Member>()
  for (const row of rows) {
    const id = str(row, "user_id", "userId", "id", "player_id", "playerId")
    if (!id || map.has(id)) continue
    map.set(id, {
      id,
      name: str(row, "osu_name", "osuName", "name", "username") || id.slice(0, 8),
      avatar: str(row, "osu_avatar", "avatar", "avatarUrl") || null,
      inTeam: row.player_id != null && row.user_id != null,
      isEditor: row.is_editor === true,
    })
  }
  return [...map.values()]
}

function readCaptainId(workspace: Record<string, unknown> | undefined): string {
  const settings = asRecord(workspace?.settings) ?? {}
  return str(workspace ?? {}, "captain_id", "captainId", "captainUserId") ||
    str(settings, "captain_id", "captainId", "captainUserId")
}

export function WorkspaceMembersPanel({
  workspace,
  teamId,
  lng,
  canManage = true,
  onWorkspaceChange,
}: {
  workspace: Record<string, unknown> | undefined
  teamId: string
  lng: string
  canManage?: boolean
  onWorkspaceChange?: (next: Record<string, unknown>) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const workspaceId = str(workspace ?? {}, "id")
  const members = readMembers(workspace)
  const captainId = readCaptainId(workspace)

  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteTarget, setInviteTarget] = useState("")
  const [inviteUrl, setInviteUrl] = useState("")
  const [transferId, setTransferId] = useState("")
  const [removeId, setRemoveId] = useState("")

  const joinLink = useQuery({
    queryKey: ["workspace-join-link", workspaceId],
    queryFn: () => getWorkspaceJoinLink(workspaceId),
    enabled: Boolean(workspaceId) && canManage,
  })
  const invites = useQuery({
    queryKey: ["workspace-invites", workspaceId],
    queryFn: () => listWorkspaceInvites(workspaceId),
    enabled: Boolean(workspaceId) && canManage,
  })

  function joinUrl(token: string) {
    if (typeof window === "undefined") return ""
    return `${window.location.origin}/${lng}/sheets/invites/${token}`
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      notify.success(t("dashboard:sheets.copied"))
    } catch (error) {
      notify.error(error)
    }
  }

  const joinMutation = useMutation({
    mutationFn: () => createWorkspaceJoinLink(workspaceId),
    onSuccess: (result) => {
      const token = str(asRecord(result) ?? {}, "token")
      if (token) void copy(joinUrl(token))
      void qc.invalidateQueries({ queryKey: ["workspace-join-link", workspaceId] })
    },
    onError: (error) => notify.error(error),
  })
  const revokeMutation = useMutation({
    mutationFn: () => revokeWorkspaceJoinLink(workspaceId),
    onSuccess: () => {
      notify.success(t("dashboard:sheets.joinLinkRevoked"))
      void qc.invalidateQueries({ queryKey: ["workspace-join-link", workspaceId] })
    },
    onError: (error) => notify.error(error),
  })
  const inviteMutation = useMutation({
    mutationFn: () => {
      const target = inviteTarget.trim()
      const body = /^\d{1,10}$/.test(target) ? { user_id: toEntityId(target) } : { discord_id: target }
      return createWorkspaceInvite(workspaceId, body)
    },
    onSuccess: (result) => {
      const data = asRecord(result) ?? {}
      const url = str(data, "inviteUrl")
      if (url) setInviteUrl(url)
      if (data.dmQueued) notify.success(t("dashboard:sheets.inviteDmQueued"))
      else notify.success(t("dashboard:sheets.inviteCreated"))
      setInviteTarget("")
      void qc.invalidateQueries({ queryKey: ["workspace-invites", workspaceId] })
    },
    onError: (error) => notify.error(error),
  })
  const transferMutation = useMutation({
    mutationFn: (user_id: string) => transferTeamCaptain(teamId, user_id),
    onSuccess: () => {
      notify.success(t("dashboard:sheets.captainTransferred"))
      setTransferId("")
      void qc.invalidateQueries({ queryKey: ["user-workspace"] })
    },
    onError: (error) => notify.error(error),
  })
  const editorMutation = useMutation({
    mutationFn: (member: Member) => setTeamSheetEditor(teamId, member.id, !member.isEditor),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["user-workspace"] }),
    onError: (error) => notify.error(error),
  })
  const removeMutation = useMutation({
    mutationFn: (user_id: string) => removeWorkspaceMember(workspaceId, user_id),
    onSuccess: (next) => {
      onWorkspaceChange?.(asRecord(next) ?? {})
      setRemoveId("")
      notify.success(t("dashboard:common.deleted"))
    },
    onError: (error) => notify.error(error),
  })

  const token = str(asRecord(joinLink.data) ?? {}, "token")
  const inviteRows = (invites.data ?? []).map((row) => asRecord(row) ?? {})

  return (
    <Stack spacing="loose">
      <Panel variant="muted" tight>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:sheets.joinLinkTitle")}</Text>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="tight">
            <FieldDescription>{t("dashboard:sheets.joinLinkHint")}</FieldDescription>
            {token ? (
              <Toolbar>
                <Input readOnly value={joinUrl(token)} />
                <Button size="sm" variant="outline" onClick={() => void copy(joinUrl(token))}>
                  <IconLink className="icon icon--sm" />
                  {t("dashboard:sheets.joinLinkCopy")}
                </Button>
                {canManage ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={joinMutation.isPending}
                      onClick={() => joinMutation.mutate()}
                    >
                      {t("dashboard:sheets.joinLinkRotate")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={revokeMutation.isPending}
                      onClick={() => revokeMutation.mutate()}
                    >
                      {t("dashboard:sheets.joinLinkRevoke")}
                    </Button>
                  </>
                ) : null}
              </Toolbar>
            ) : null}
            {!token && canManage ? (
              <Button
                size="sm"
                disabled={!workspaceId}
                loading={joinMutation.isPending}
                onClick={() => joinMutation.mutate()}
              >
                {t("dashboard:sheets.joinLinkCreate")}
              </Button>
            ) : null}
          </Stack>
        </Panel.Body>
      </Panel>

      {canManage ? (
        <Panel variant="muted" tight>
          <Panel.Header>
            <Toolbar>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:sheets.inviteTitle")}</Text>
              <Button size="sm" variant="outline" onClick={() => setInviteOpen(true)}>
                {t("dashboard:common.add")}
              </Button>
            </Toolbar>
          </Panel.Header>
          <Panel.Body>
            {inviteUrl ? (
              <Toolbar>
                <Input readOnly value={inviteUrl} />
                <IconButton variant="ghost" onClick={() => void copy(inviteUrl)} aria-label={t("dashboard:common.copy")}><IconCopy aria-hidden /></IconButton>
              </Toolbar>
            ) : null}
            {inviteRows.length === 0 ? (
              <Text muted>{t("dashboard:sheets.noInvites")}</Text>
            ) : (
              <Stack spacing="tight">
                {inviteRows.map((row, index) => (
                  <Toolbar key={str(row, "id") || index}>
                    <Text>{str(row, "username", "user_id")}</Text>
                    <StatusChip status={str(row, "status") || "pending"} />
                  </Toolbar>
                ))}
              </Stack>
            )}
          </Panel.Body>
        </Panel>
      ) : null}

      <Panel variant="muted" tight>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:sheets.membersTitle")}</Text>
        </Panel.Header>
        <Panel.Body>
          {members.length === 0 ? (
            <EmptyState title={t("dashboard:sheets.noMembers")} />
          ) : (
            <Stack spacing="tight">
              {members.some((member) => member.inTeam) ? (
                <FieldDescription>
                  {t("dashboard:sheets.teamMembersHint")} {t("dashboard:sheets.editorHint")}
                </FieldDescription>
              ) : null}
              {members.map((member) => (
                <Toolbar key={member.id}>
                  <EntityThumb kind="avatar" name={member.name} src={member.avatar} />
                  <Text>{member.name}</Text>
                  {captainId === member.id ? (
                    <Badge>{t("dashboard:teams.captain")}</Badge>
                  ) : null}
                  {member.isEditor && captainId !== member.id ? (
                    <Badge variant="outline">{t("dashboard:sheets.editor")}</Badge>
                  ) : null}
                  {canManage && member.inTeam && captainId !== member.id ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={editorMutation.isPending && editorMutation.variables?.id === member.id}
                      onClick={() => editorMutation.mutate(member)}
                    >
                      {t(member.isEditor ? "dashboard:sheets.editorRevoke" : "dashboard:sheets.editorGrant")}
                    </Button>
                  ) : null}
                  {canManage && captainId !== member.id && member.inTeam ? (
                    <IconButton variant="ghost" onClick={() => setTransferId(member.id)} aria-label={t("dashboard:sheets.transferCaptain")}><IconCrown aria-hidden /></IconButton>
                  ) : null}
                  {canManage && captainId !== member.id && !member.inTeam ? (
                    <IconButton variant="ghost" onClick={() => setRemoveId(member.id)} aria-label={t("dashboard:common.remove")}><IconUserMinus aria-hidden /></IconButton>
                  ) : null}
                </Toolbar>
              ))}
            </Stack>
          )}
        </Panel.Body>
      </Panel>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:sheets.inviteTitle")}</DialogTitle>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:sheets.inviteDiscordId")}
              description={t("dashboard:sheets.inviteUserHint")}
            >
              <Input
                value={inviteTarget}
                onChange={(event) => setInviteTarget(event.target.value)}
                placeholder={t("dashboard:sheets.inviteDiscordId")}
              />
            </FormField>
            <Toolbar>
              <Button
                disabled={!inviteTarget.trim()}
                loading={inviteMutation.isPending}
                onClick={() => inviteMutation.mutate()}
              >
                {t("dashboard:sheets.inviteSend")}
              </Button>
              <Button variant="outline" onClick={() => setInviteOpen(false)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(transferId)} onOpenChange={(open) => !open && setTransferId("")}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:sheets.transferCaptain")}</DialogTitle>
          </DialogHeader>
          <Toolbar>
            <Button loading={transferMutation.isPending} onClick={() => transferMutation.mutate(transferId)}>
              {t("dashboard:common.confirm")}
            </Button>
            <Button variant="outline" onClick={() => setTransferId("")}>
              {t("dashboard:common.cancel")}
            </Button>
          </Toolbar>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(removeId)} onOpenChange={(open) => !open && setRemoveId("")}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:sheets.removeMember")}</DialogTitle>
          </DialogHeader>
          <Toolbar>
            <Button
              variant="destructive"
              loading={removeMutation.isPending}
              onClick={() => removeMutation.mutate(removeId)}
            >
              {t("dashboard:common.confirm")}
            </Button>
            <Button variant="outline" onClick={() => setRemoveId("")}>
              {t("dashboard:common.cancel")}
            </Button>
          </Toolbar>
        </DialogContent>
      </Dialog>
    </Stack>
  )
}
