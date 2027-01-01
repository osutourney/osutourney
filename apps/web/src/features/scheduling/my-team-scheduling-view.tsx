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
import Link from "next/link"
import { DateTimeField } from "@/components/datetime-range-field"
import { ListRow } from "@/components/list-row"
import { StatusChip } from "@/components/status-chip"
import { EntitySelect } from "@/components/entity-select"
import { formatCell } from "@/lib/format-record"
import { formatDateTime } from "@/lib/format-date"
import { KIND_LABELS, proposedTime } from "@/features/scheduling/my-team-scheduling-model"
import type { MyTeamSchedulingPageModel } from "@/features/scheduling/use-my-team-scheduling-page"

export function MyTeamSchedulingView({ model }: { model: MyTeamSchedulingPageModel }) {
  const {
    t,
    user,
    loading,
    login,
    myTeamBase,
    editionName,
    isLivePace,
    reqKind,
    setReqKind,
    proposedAt,
    setProposedAt,
    lobbyId,
    setLobbyId,
    picksLobby,
    requests,
    lobbies,
    createReq,
    peerAccept,
    requestRows,
    lng,
  } = model

  if (loading) return <LoadingState>{t("common.loading")}</LoadingState>

  if (isLivePace) {
    return (
      <EmptyState
        title={t("edition.moduleDisabledTitle")}
        description={t("edition.myTeamLivePaceHint")}
      />
    )
  }

  if (!user) {
    return (
      <Stack spacing="loose">
        <PageHeader
          title={t("dashboard:nav.scheduling")}
          description={t("edition.myTeamSchedulingDescription")}
        />
        <EmptyState title={t("edition.myTeamSignIn")} description={t("edition.myTeamSignInHint")}>
          <Button onClick={() => login(`${window.location.origin}${myTeamBase}/scheduling`)}>
            {t("auth.login")}
          </Button>
        </EmptyState>
      </Stack>
    )
  }

  return (
      <Stack spacing="loose">
        <PageHeader
          title={t("dashboard:nav.scheduling")}
          description={
            editionName
              ? `${t("edition.myTeamSchedulingDescription")} · ${editionName}`
              : t("edition.myTeamSchedulingDescription")
          }
          actions={
            <Toolbar>
              <Button size="sm" variant="outline" render={<Link href={myTeamBase} />}>
                {t("edition.myTeamOverview")}
              </Button>
            </Toolbar>
          }
        />

        <Panel variant="glass">
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("dashboard:availability.createRequestTitle")}</Text>
          </Panel.Header>
          <Panel.Body>
            <Toolbar>
              <EntitySelect
                value={reqKind}
                onValueChange={(next) => setReqKind(next ?? "qualifier_join")}
                className="availability-request-kind"
                options={[
                  { value: "qualifier_join", label: t("dashboard:availability.kindQualifierJoin") },
                  { value: "qualifier_propose_lobby", label: t("dashboard:availability.kindProposeLobby") },
                  { value: "qualifier_switch_lobby", label: t("dashboard:availability.kindSwitchLobby") },
                  { value: "bracket_propose_time", label: t("dashboard:availability.kindBracketTime") },
                ]}
              />
              {picksLobby ? (
                <EntitySelect
                  value={lobbyId || null}
                  onValueChange={(next) => setLobbyId(next ?? "")}
                  placeholder={
                    lobbies.data?.length === 0
                      ? t("dashboard:availability.noOpenLobbies")
                      : t("dashboard:availability.pickLobby")
                  }
                  options={(lobbies.data ?? []).map((lobby) => ({
                    value: String(lobby.id),
                    label: [
                      String(lobby.name ?? lobby.id),
                      typeof lobby.scheduledAt === "string" ? formatDateTime(lobby.scheduledAt, { locale: lng }) : null,
                    ].filter(Boolean).join(" · "),
                  }))}
                />
              ) : (
                <DateTimeField
                  value={proposedAt}
                  onChange={setProposedAt}
                  aria-label={t("dashboard:availability.proposedTime")}
                  empty={t("common.pickDateTime")}
                />
              )}
              <Button onClick={() => createReq.mutate()} loading={createReq.isPending}>
                {t("dashboard:common.create")}
              </Button>
            </Toolbar>
            <Text muted style={{ marginTop: "0.5rem", display: "block" }}>
              {t("dashboard:scheduling.consensusHint")}
            </Text>
          </Panel.Body>
        </Panel>

        {requests.isLoading ? <LoadingState>{t("common.loading")}</LoadingState> : null}
        {!requests.isLoading && requestRows.length === 0 ? (
          <EmptyState
            title={t("dashboard:scheduling.empty")}
            description={t("dashboard:scheduling.emptyHint")}
          />
        ) : null}
        {!requests.isLoading && requestRows.length > 0 ? (
          <div className="list-stack">
            {requestRows.map((row) => {
              const id = String(row.id ?? "")
              const status = String(row.status ?? "pending")
              const kind = String(row.type ?? row.kind ?? "—")
              const canPeerAccept =
                kind === "bracket_propose_time"
                && status === "pending"
                && user?.id
                && String(row.requested_by ?? row.requestedBy ?? "") !== String(user.id)
              return (
                <ListRow
                  key={id || `${kind}-${String(row.created_at)}`}
                  title={KIND_LABELS[kind] ? t(`dashboard:availability.${KIND_LABELS[kind]}`) : kind}
                  status={<StatusChip kind="generic" status={status} />}
                  meta={
                    <span className="list-row__meta-item">
                      <strong>{t("dashboard:common.colWhen")}</strong>{" "}
                      {formatCell(proposedTime(row) ?? row.createdAt)}
                    </span>
                  }
                  menu={
                    canPeerAccept ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={peerAccept.isPending}
                        onClick={() => peerAccept.mutate(id)}
                      >
                        {t("dashboard:scheduling.peerAccept") || "Accept as captain"}
                      </Button>
                    ) : null
                  }
                />
              )
            })}
          </div>
        ) : null}
      </Stack>
  )
}
