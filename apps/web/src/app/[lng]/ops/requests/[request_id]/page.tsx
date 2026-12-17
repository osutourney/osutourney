"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { JsonBlock } from "@/components/json-block"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { useAuth } from "@/features/auth/auth-provider"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  approveOpsRequest,
  getOpsRequest,
  rejectOpsRequest,
} from "@/features/ops/api"
import { formatOpsDate } from "@/features/ops/ops-rows"
import { formatCell } from "@/lib/format-record"

export default function OpsRequestDetailPage() {
  const { lng, request_id } = useParams<{ lng: string; request_id: string }>()
  const { t } = useSiteI18n(lng)
  const { user } = useAuth()
  const notify = useNotify()
  const qc = useQueryClient()
  const query = useQuery({
    queryKey: ["ops-request", request_id],
    queryFn: () => getOpsRequest(request_id),
  })

  if (query.isLoading) return <LoadingState />
  if (query.isError || !query.data) {
    return (
      <OpsPageChrome
        title={t("dashboard:ops.requestDetailTitle")}
        crumb={t("dashboard:ops.requestDetailTitle")}
      >
        <EmptyState title={t("dashboard:ops.requestNotFound")} />
        <Button
          variant="outline"
          render={<Link href={`/${lng}/ops/requests`} />}
        >
          {t("dashboard:ops.backToRequests")}
        </Button>
      </OpsPageChrome>
    )
  }

  const row = query.data as Record<string, unknown>
  const pending = String(row.status ?? "") === "pending"

  return (
    <OpsPageChrome
      title={t("dashboard:ops.requestDetailTitle")}
      crumb={String(row.type ?? row.id ?? t("dashboard:ops.requestDetailTitle"))}
      description={t("dashboard:ops.requestDetailDescription")}
      actions={
        <Toolbar>
          <Button variant="outline" render={<Link href={`/${lng}/ops/requests`} />}>
            {t("dashboard:ops.backToRequests")}
          </Button>
          {pending ? (
            <>
              <Button
                disabled={!user?.id}
                onClick={() =>
                  void approveOpsRequest(request_id, { reviewed_by: user!.id })
                    .then(() => {
                      notify.success(t("dashboard:ops.approve"))
                      void qc.invalidateQueries({ queryKey: ["ops-request", request_id] })
                      void qc.invalidateQueries({ queryKey: ["ops-requests"] })
                    })
                    .catch((e) => notify.error(e))
                }
              >
                {t("dashboard:ops.approve")}
              </Button>
              <Button
                variant="destructive"
                disabled={!user?.id}
                onClick={() =>
                  void rejectOpsRequest(request_id, { reviewed_by: user!.id })
                    .then(() => {
                      notify.success(t("dashboard:ops.reject"))
                      void qc.invalidateQueries({ queryKey: ["ops-request", request_id] })
                      void qc.invalidateQueries({ queryKey: ["ops-requests"] })
                    })
                    .catch((e) => notify.error(e))
                }
              >
                {t("dashboard:ops.reject")}
              </Button>
            </>
          ) : null}
        </Toolbar>
      }
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stack spacing="tight">
            <Text muted>{t("dashboard:common.colStatus")}</Text>
            <StatusChip status={String(row.status ?? "")} />
          </Stack>
        </Panel>
        <Panel variant="glass" tight>
          <Stack spacing="tight">
            <Text muted>{t("dashboard:common.colType")}</Text>
            <Text style={{ fontWeight: 600 }}>{formatCell(row.type)}</Text>
          </Stack>
        </Panel>
        <Panel variant="glass" tight>
          <Stack spacing="tight">
            <Text muted>{t("dashboard:ops.colWhen")}</Text>
            <Text>{formatOpsDate(row.createdAt ?? row.created_at)}</Text>
          </Stack>
        </Panel>
      </div>

      <Panel>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:ops.requestDetailTitle")}</Text>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="loose">
            <div>
              <Text muted>{t("dashboard:ops.colUsername")}</Text>
              <Text>{formatCell(row.user_id)}</Text>
            </div>
            <div>
              <Text muted>{t("dashboard:ops.statTournaments")}</Text>
              <Text>{formatCell(row.tournament_id)}</Text>
            </div>
            <div>
              <Text muted>{t("dashboard:ops.reviewedBy")}</Text>
              <Text>{formatCell(row.reviewed_by)}</Text>
            </div>
            <div>
              <Text muted>{t("dashboard:ops.colPayload")}</Text>
              <JsonBlock value={row.payload ?? {}} />
            </div>
            <div>
              <Text muted>{t("dashboard:ops.colResolution")}</Text>
              <JsonBlock value={row.resolution ?? {}} />
            </div>
          </Stack>
        </Panel.Body>
      </Panel>
    </OpsPageChrome>
  )
}
